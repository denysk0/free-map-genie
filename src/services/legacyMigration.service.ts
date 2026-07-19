import { createService } from "@/common/messaging";
import {
  LegacyIndexedDbNoteSchema,
  LegacyIndexedDbPresetOrderSchema,
  LegacyIndexedDbPresetSchema,
  LegacyIndexedDbRecordSchema,
  LegacyMigrationSnapshotSchema,
  buildLocalStorageV1Migration,
  buildLocalStorageV2Migration,
  normalizeMigratedUserData,
  summarizeMigrationData,
  type LegacyMigrationSnapshot,
} from "@/common/storage/migration";

class LegacyMigrationService {
  private getHost(domain: string) {
    try {
      return new URL(domain).host;
    } catch {
      return new URL(`https://${domain}`).host;
    }
  }

  private assertSameOrigin(domain: string) {
    if (this.getHost(domain) !== window.location.host) {
      throw new Error("Cross-origin legacy storage is unavailable");
    }
  }

  private async databaseExists(name: string) {
    if (typeof indexedDB.databases !== "function") return true;
    try {
      const entries = await indexedDB.databases();
      return entries.some((entry) => entry.name === name);
    } catch {
      return true;
    }
  }

  private openIndexedDb(name: string) {
    return new Promise<IDBDatabase | null>((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
      request.onupgradeneeded = () => {
        request.transaction?.abort();
        resolve(null);
      };
      request.onsuccess = () => resolve(request.result);
      request.onblocked = () => reject(new Error("Legacy storage is blocked"));
    });
  }

  private readStore<T>(
    database: IDBDatabase,
    storeName: string
  ): Promise<T[]> {
    return new Promise((resolve, reject) => {
      if (!database.objectStoreNames.contains(storeName)) {
        resolve([]);
        return;
      }

      const transaction = database.transaction(storeName, "readonly");
      const request = transaction.objectStore(storeName).getAll();
      request.onerror = () =>
        reject(request.error ?? new Error(`Legacy ${storeName} read failed`));
      request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
      transaction.onerror = () =>
        reject(transaction.error ?? new Error(`Legacy ${storeName} transaction failed`));
      transaction.onabort = () =>
        reject(transaction.error ?? new Error(`Legacy ${storeName} transaction aborted`));
    });
  }

  private async readIndexedDbGame(gameId: number, legacyUserId: number) {
    const database = (await this.databaseExists("fmg:database"))
      ? await this.openIndexedDb("fmg:database")
      : null;
    if (!database) {
      return null;
    }

    try {
      const [
        rawLocations,
        rawCategories,
        rawPresets,
        rawPresetOrdering,
        rawNotes,
      ] = await Promise.all([
        this.readStore<unknown>(
          database,
          database.objectStoreNames.contains("locations_v2")
            ? "locations_v2"
            : "locations"
        ),
        this.readStore<unknown>(
          database,
          database.objectStoreNames.contains("categories_v2")
            ? "categories_v2"
            : "categories"
        ),
        this.readStore<unknown>(database, "presets"),
        this.readStore<unknown>(database, "presetsOrdering"),
        this.readStore<unknown>(database, "notes"),
      ]);

      const locations = rawLocations
        .map((record) => LegacyIndexedDbRecordSchema.parse(record))
        .filter((record) => record.game_id === gameId && record.user_id === legacyUserId)
        .map((record) => record.id);
      const categories = rawCategories
        .map((record) => LegacyIndexedDbRecordSchema.parse(record))
        .filter((record) => record.game_id === gameId && record.user_id === legacyUserId)
        .map((record) => record.id);
      const presets = rawPresets
        .map((record) => LegacyIndexedDbPresetSchema.parse(record))
        .filter((record) => record.game_id === gameId && record.user_id === legacyUserId)
        .map(({ game_id: _, user_id: __, ...preset }) => preset);
      const presetOrdering = rawPresetOrdering
        .map((record) => LegacyIndexedDbPresetOrderSchema.parse(record))
        .filter((record) => record.game_id === gameId && record.user_id === legacyUserId)
        .sort((a, b) => a.order - b.order)
        .map((record) => record.id);
      const notes = rawNotes
        .map((record) => LegacyIndexedDbNoteSchema.parse(record))
        .filter((record) => record.game_id === gameId && record.user_id === legacyUserId)
        .map(({ game_id: _, ...note }) => note);

      const data = normalizeMigratedUserData({
        locations: Object.fromEntries(locations.map((id) => [String(id), true] as const)),
        trackedCategoryIds: categories,
        presets,
        presetOrdering,
        notes,
      });

      return Object.keys(data.locations).length > 0 ||
        data.trackedCategoryIds.length > 0 ||
        data.presets.length > 0 ||
        data.presetOrdering.length > 0 ||
        data.notes.length > 0
        ? data
        : null;
    } finally {
      database.close();
    }
  }

  private readLocalStorageV2(gameId: number, legacyUserId: number) {
    const prefix = `fmg:game_${gameId}:map_`;
    const suffix = `:user_${legacyUserId}`;
    const entries: unknown[] = [];

    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key || !key.startsWith(prefix) || !key.endsWith(suffix)) {
        continue;
      }
      const value = localStorage.getItem(key);
      if (!value) {
        continue;
      }
      entries.push(JSON.parse(value));
    }

    return entries.length > 0 ? buildLocalStorageV2Migration(entries) : null;
  }

  private readLocalStorageV1(gameId: number, legacyUserId: number) {
    const key = `mg:game_${gameId}:user_${legacyUserId}:v5`;
    const value = localStorage.getItem(key);
    if (!value) {
      return null;
    }
    return buildLocalStorageV1Migration(JSON.parse(value));
  }

  public async readActiveGame(
    domain: string,
    gameId: number,
    legacyUserId: number
  ): Promise<LegacyMigrationSnapshot | null> {
    this.assertSameOrigin(domain);

    const indexedDbData = await this.readIndexedDbGame(gameId, legacyUserId);
    const source =
      indexedDbData !== null
        ? { source: "indexeddb" as const, data: indexedDbData }
        : (() => {
            const v2Data = this.readLocalStorageV2(gameId, legacyUserId);
            if (v2Data) {
              return { source: "localStorage-v2" as const, data: v2Data };
            }
            const v1Data = this.readLocalStorageV1(gameId, legacyUserId);
            return v1Data
              ? { source: "localStorage-v1" as const, data: v1Data }
              : null;
          })();

    if (!source) {
      return null;
    }

    const summary = await summarizeMigrationData(source.data);
    return LegacyMigrationSnapshotSchema.parse({
      domain,
      gameId,
      legacyUserId,
      source: source.source,
      recordCount: summary.recordCount,
      checksum: summary.checksum,
      data: summary.data,
    });
  }
}

const legacyMigrationService = createService({
  context: LegacyMigrationService,
  namespace: "LegacyMigrationService",
  heartbeatTimeout: import.meta.env.SERVICE_TIMEOUT,
});

namespace legacyMigrationService {
  export type Instance = createService.User<typeof LegacyMigrationService>;
}

export default legacyMigrationService;
