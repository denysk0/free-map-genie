import { nanoid } from "nanoid";
import { DexieDatabase } from "@/common/storage/databases";
import {
  DiagnosticRingBuffer,
  HealthRegistry,
  mergeHealthSnapshots,
  summarizeHealth,
  toDiagnosticMessage,
} from "@/common/diagnostics";
import { Migrator } from "@/common/storage/migrator";
import { createService, type ProxiedObject } from "@/common/messaging";
import { getAuthToken, restoreAuthToken, setAuthToken } from "@/common/auth";
import { normalizeStorageError } from "@/common/storage/databases/dexie/errors";

import { MapgenieService } from "./mapgenie.service";

import {
  Key,
  countUserDataRecords,
  type UserData,
} from "@/common/storage";
import {
  Note as NoteSchema,
  Preset as PresetSchema,
} from "@/common/storage/format";
import type { LegacyMigrationSnapshot } from "@/common/storage/migration";
import { validatePresetOrdering } from "@/common/storage/ownership";
import type { Bookmark } from "@/common/bookmark";
import type { BackupOperation } from "@/common/storage/databases/dexie/repositories";

interface ScopedProfileSummary {
  id: number;
  name: string;
}

class BackendService {
  private readonly database = new DexieDatabase();
  private readonly migrator = new Migrator(this.database);
  private readonly health = new HealthRegistry();
  private readonly issues = new DiagnosticRingBuffer();
  private readonly authReady = restoreAuthToken().then(() => undefined);

  private readonly mapgenie = new MapgenieService();

  public constructor() {
    this.health.set("database", "initializing", "Waiting for storage");
    this.health.set("activeProfile", "initializing", "Waiting for profile");
    this.health.set("lastRead", "unavailable", null);
    this.health.set("lastWrite", "unavailable", null);
    this.updatePersistenceHealth();
  }

  private recordIssue(source: string, error: unknown, fallback: string) {
    this.issues.push(source, toDiagnosticMessage(error, fallback));
  }

  private async trackRead<T>(operation: string, callback: () => Promise<T>) {
    try {
      const result = await callback();
      this.health.set("lastRead", "healthy", operation);
      return result;
    } catch (error) {
      this.health.set(
        "lastRead",
        "failed",
        toDiagnosticMessage(error, operation)
      );
      this.recordIssue(operation, error, operation);
      throw error;
    }
  }

  private async trackWrite<T>(operation: string, callback: () => Promise<T>) {
    try {
      const result = await callback();
      this.health.set("lastWrite", "healthy", operation);
      return result;
    } catch (error) {
      this.health.set(
        "lastWrite",
        "failed",
        toDiagnosticMessage(error, operation)
      );
      this.recordIssue(operation, error, operation);
      throw error;
    }
  }

  private updatePersistenceHealth() {
    const persisted = typeof navigator.storage?.persisted === "function";
    const persist = typeof navigator.storage?.persist === "function";
    const estimate = typeof navigator.storage?.estimate === "function";

    if (!persisted && !persist && !estimate) {
      this.health.set("persistence", "unavailable", "Storage APIs are unavailable");
      return;
    }

    if (persisted) {
      this.health.set("persistence", "initializing", "Checking storage persistence");
      return;
    }

    this.health.set("persistence", "healthy", "Persistence is best effort");
  }

  private async ready() {
    try {
      this.health.set("database", "initializing", "Opening storage");
      await this.database.open();
      this.health.set("database", "healthy", "Storage is available");
    } catch (error) {
      this.health.set(
        "database",
        "failed",
        toDiagnosticMessage(error, "Storage is unavailable")
      );
      this.recordIssue("database.open", error, "Storage open failed");
      throw error;
    }
  }

  private async hasAuthToken() {
    await this.authReady;
    return !!getAuthToken();
  }

  private async getActiveKey(gameId: number) {
    await this.ready();
    const profile = await this.ensureActiveProfile();
    this.health.set("activeProfile", "healthy", "Active profile is available");
    return new Key(gameId, profile.id);
  }

  private async backupActive(
    operation: BackupOperation,
    gameIds?: number[]
  ) {
    const profile = await this.ensureActiveProfile();
    return this.database.createBackup(profile.id, gameIds, operation);
  }

  private toProfileSummary(profile: { id: number; name: string }): ScopedProfileSummary {
    return {
      id: profile.id,
      name: profile.name,
    };
  }

  private async withRollback<T>(
    userId: number,
    gameIds: number[],
    operation: BackupOperation,
    callback: () => Promise<T>
  ) {
    const backup = await this.database.createBackup(userId, gameIds, operation);
    try {
      return await callback();
    } catch (error) {
      try {
        await this.database.import(userId, backup.games);
      } catch (recoveryError) {
        const failure = toDiagnosticMessage(error, "Operation failed");
        const recovery = toDiagnosticMessage(
          recoveryError,
          "Automatic recovery failed"
        );
        throw new Error(`${failure}. ${recovery}.`);
      }
      throw error;
    }
  }

  private async storageOperation<T>(
    operation: string,
    callback: () => Promise<T>
  ) {
    try {
      return await this.trackWrite(operation, callback);
    } catch (error) {
      throw normalizeStorageError(error, operation);
    }
  }

  public getAuthToken() {
    return getAuthToken();
  }

  public async setAuthToken(token: string | null) {
    await setAuthToken(token);
  }

  public isLoggedIn() {
    const authToken = this.getAuthToken();
    return !!authToken;
  }

  public async openStorage() {
    await this.ready();
  }

  public storageEstimate() {
    return navigator.storage?.estimate?.();
  }

  public isStoragePersisted() {
    return navigator.storage?.persisted?.() ?? Promise.resolve(false);
  }

  public async storageRequestPersist() {
    return navigator.storage?.persist?.() ?? false;
  }

  public async storageDiagnostic() {
    try {
      const [estimate, persisted] = await Promise.all([
        this.storageEstimate(),
        this.isStoragePersisted(),
      ]);
      await this.trackWrite("storage self-test", () => this.database.selfTest());
      this.health.set(
        "persistence",
        "healthy",
        persisted ? "Persistent storage granted" : "Persistence is best effort"
      );
      return {
        available: true,
        persisted,
        usage: estimate?.usage ?? null,
        quota: estimate?.quota ?? null,
      };
    } catch (error) {
      this.recordIssue("storage.diagnostic", error, "Storage diagnostic failed");
      throw error;
    }
  }

  public async getHealthSnapshot() {
    const snapshot = this.health.snapshot();

    try {
      const [persisted, profile] = await Promise.all([
        this.trackRead("storage persistence check", () => this.isStoragePersisted()),
        this.trackRead("active profile check", () => this.getActiveProfile()),
      ]);

      this.health.set(
        "persistence",
        "healthy",
        persisted ? "Persistent storage granted" : "Persistence is best effort"
      );
      this.health.set(
        "activeProfile",
        profile ? "healthy" : "unavailable",
        profile ? "Active profile is available" : "No active profile"
      );
    } catch (error) {
      this.recordIssue("health.snapshot", error, "Health snapshot failed");
    }

    return mergeHealthSnapshots(snapshot, this.health.snapshot());
  }

  public async getDiagnosticReport() {
    const health = await this.getHealthSnapshot();
    health.components.backgroundPort = {
      state: "healthy",
      detail: "Background runtime port is available",
      updatedAt: Date.now(),
    };
    health.overall = summarizeHealth(health.components);
    const persisted =
      typeof navigator.storage?.persisted === "function"
        ? await this.isStoragePersisted().catch(() => false)
        : false;

    return {
      createdAt: Date.now(),
      health,
      recentIssues: this.issues.snapshot(),
      browser: {
        userAgent: navigator.userAgent,
        language: navigator.language,
        online: navigator.onLine,
      },
      extension: {
        version: import.meta.env.PKG_VERSION,
      },
      schema: {
        formatVersion: 3,
        schemaVersion: 3,
      },
      capabilities: {
        share: typeof navigator.share === "function",
        storageEstimate: typeof navigator.storage?.estimate === "function",
        storagePersist: typeof navigator.storage?.persist === "function",
        storagePersisted: persisted,
      },
    };
  }

  public async migrate(domain: string, key: Key, snapshot: LegacyMigrationSnapshot | null) {
    await this.migrator.migrate(domain, key, snapshot);
  }

  public async updateUser(gameId: number) {
    await this.ready();
    if (!(await this.hasAuthToken())) {
      return;
    }

    const userData = await this.trackRead("account profile refresh", () =>
      this.mapgenie.fetchUser(gameId)
    );

    await this.database.profiles.replaceUser(userData.id, userData.username);
  }

  public async importFromMapgenieAccount(key: Key) {
    await this.ready();
    if (!(await this.hasAuthToken())) {
      throw new Error("User is not logged in");
    }

    const user = await this.trackRead("account import read", () =>
      this.mapgenie.fetchUser(key.gameId)
    );
    await this.trackWrite("account import", () =>
      this.withRollback(key.userId, [key.gameId], "account-import", () =>
        this.database.importMapgenie(key, user)
      )
    );
  }

  public async importActiveGameFromMapgenieAccount(gameId: number) {
    return this.importFromMapgenieAccount(await this.getActiveKey(gameId));
  }

  public async migrateActiveGame(
    domain: string,
    gameId: number,
    snapshot: LegacyMigrationSnapshot | null
  ) {
    await this.migrate(domain, await this.getActiveKey(gameId), snapshot);
  }

  public async import(games: Record<number, UserData>) {
    await this.ready();
    const user = await this.database.profiles.getActive();
    if (user === null) {
      throw new Error("No active user profile found");
    }

    const gameIds = Object.keys(games).map(Number);
    return this.trackWrite("file import", () =>
      this.withRollback(user.id, gameIds, "file-import", () =>
        this.database.import(user.id, games)
      )
    );
  }

  public async export(userId: number, gameId?: number) {
    await this.ready();
    const games = await this.trackRead("data export", () =>
      this.database.export(userId, gameId)
    );

    return { userId, games };
  }

  public async getStoredGameIds(): Promise<number[]> {
    await this.ready();
    const user = await this.database.profiles.getActive();
    if (user === null) return [];
    const games = await this.export(user.id);
    return Object.keys(games).map(Number).filter(Number.isFinite);
  }

  public async exportActiveUser(gameId?: number) {
    await this.ready();
    const user = await this.database.profiles.getActive();
    if (user === null) {
      throw new Error("No active user profile found");
    }
    return this.export(user.id, gameId);
  }

  public async getActiveBackups() {
    const profile = await this.ensureActiveProfile();
    const backups = await this.trackRead("backup list", () =>
      this.database.listBackups(profile.id)
    );
    return backups.map(
      ({
        id,
        createdAt,
        operation,
        gameIds,
        recordCount,
        formatVersion,
        schemaVersion,
        extensionVersion,
      }) => ({
        id,
        createdAt,
        operation,
        gameIds,
        recordCount,
        formatVersion,
        schemaVersion,
        extensionVersion,
      })
    );
  }

  public async previewImport(games: Record<number, UserData>) {
    const profile = await this.ensureActiveProfile();
    const entries = Object.entries(games).map(([gameId, data]) => ({
      gameId: Number(gameId),
      recordCount: countUserDataRecords(data),
    }));
    return {
      profile: this.toProfileSummary(profile),
      games: entries,
      recordCount: entries.reduce((total, game) => total + game.recordCount, 0),
    };
  }

  public async previewActiveGame(gameId: number) {
    const profile = await this.ensureActiveProfile();
    const games = await this.database.export(profile.id, gameId);
    const data = games[String(gameId)];
    return {
      profile: this.toProfileSummary(profile),
      gameId,
      recordCount: data ? countUserDataRecords(data) : 0,
    };
  }

  public async previewActiveMap(
    gameId: number,
    mapId: number | null,
    locationIds: number[]
  ) {
    const profile = await this.ensureActiveProfile();
    return {
      profile: this.toProfileSummary(profile),
      gameId,
      mapId,
      recordCount: locationIds.length,
    };
  }

  public async previewLatestBackupRestore() {
    const profile = await this.ensureActiveProfile();
    const [backup] = await this.database.listBackups(profile.id);
    if (!backup) {
      throw new Error("No backup available");
    }
    return {
      profile: this.toProfileSummary(profile),
      gameIds: backup.gameIds,
      recordCount: backup.recordCount,
    };
  }

  public async restoreActiveBackup(id: string) {
    const profile = await this.ensureActiveProfile();
    const backup = await this.trackRead("backup verify", () =>
      this.database.getVerifiedBackup(id)
    );
    if (backup.userId !== profile.id) {
      throw new Error("Backup does not belong to the active profile");
    }
    await this.trackWrite("restore backup", () =>
      this.database.createBackup(profile.id, backup.gameIds, "restore")
    );
    await this.database.import(profile.id, backup.games);
    return {
      id: backup.id,
      gameIds: backup.gameIds,
      recordCount: backup.recordCount,
    };
  }

  public async removeActiveGame(gameId: number) {
    await this.backupActive("clear-game", [gameId]);
    await this.removeData(await this.getActiveKey(gameId));
  }

  public async deleteActiveMapLocations(
    gameId: number,
    locationIds: number[]
  ) {
    await this.backupActive("clear-map", [gameId]);
    await this.deleteLocations(await this.getActiveKey(gameId), locationIds);
  }

  public async getActiveGameData(gameId: number) {
    return this.trackRead("game data read", async () =>
      this.getData(await this.getActiveKey(gameId))
    );
  }

  public async markActiveLocationFound(
    gameId: number,
    locationId: number,
    found: boolean
  ) {
    await this.markLocationFound(
      await this.getActiveKey(gameId),
      locationId,
      found
    );
  }

  public async trackActiveCategory(
    gameId: number,
    categoryId: number,
    track: boolean
  ) {
    await this.trackCategory(
      await this.getActiveKey(gameId),
      categoryId,
      track
    );
  }

  public async addActiveNote(
    gameId: number,
    note: Omit<MG.Note, "id" | "created_at"> | string
  ) {
    return this.addNote(await this.getActiveKey(gameId), note);
  }

  public async updateActiveNote(
    gameId: number,
    id: string,
    updates: Partial<MG.Note> | string
  ) {
    const key = await this.getActiveKey(gameId);
    const input = typeof updates === "string" ? JSON.parse(updates) : updates;
    return this.database.notes.updateForKey(key, id, input);
  }

  public async deleteActiveNote(gameId: number, id: string) {
    const key = await this.getActiveKey(gameId);
    return this.database.notes.deleteForKey(key, id);
  }

  public async addActivePreset(
    gameId: number,
    preset: Omit<MG.Preset, "id" | "order"> | string,
    ordering: number[]
  ) {
    return this.addPreset(await this.getActiveKey(gameId), preset, ordering);
  }

  public async deleteActivePreset(gameId: number, id: number) {
    const key = await this.getActiveKey(gameId);
    await this.database.transaction(
      "rw",
      this.database.presets.table,
      this.database.presetsOrdering.table,
      async () => {
        await this.database.presets.deleteForKey(key, id);
        await this.database.presetsOrdering.deleteForKey(key, id);
      }
    );
  }

  public async reorderActivePresets(gameId: number, ordering: number[]) {
    await this.reorderPresets(await this.getActiveKey(gameId), ordering);
  }

  private async getData(key: Key) {
    return this.database.getData(key);
  }

  private async removeData(key: Key) {
    await this.ready();
    await this.database.removeData(key);
  }

  private async markLocationFound(key: Key, locationId: number, found: boolean) {
    await this.ready();
    await this.storageOperation("saving marker state", () =>
      this.database.locations.setFound(key, locationId, found)
    );
  }

  private async deleteLocations(key: Key, locationIds: number[]) {
    await this.ready();
    await this.storageOperation("clearing map locations", () =>
      this.database.locations.deleteIds(key, locationIds)
    );
  }

  private async trackCategory(key: Key, categoryId: number, track: boolean) {
    await this.ready();
    await this.storageOperation("saving category state", () =>
      this.database.categories.setTracked(key, categoryId, track)
    );
  }

  private async addNote(
    key: Key,
    note: Omit<MG.Note, "id" | "created_at"> | string
  ) {
    await this.ready();
    const created_at = new Date().toISOString();
    const input = typeof note === "string" ? JSON.parse(note) : note;
    const normalized = NoteSchema.omit({ id: true }).parse({
      ...input,
      user_id: key.userId,
      created_at,
    });
    const { user_id, ...storedNote } = normalized;
    const id = await this.storageOperation("adding a note", () =>
      this.database.notes.add(key, storedNote)
    );
    return { ...normalized, id };
  }

  private async addPreset(
    key: Key,
    preset: Omit<MG.Preset, "id" | "order"> | string,
    ordering: number[]
  ) {
    await this.ready();
    const input = typeof preset === "string" ? JSON.parse(preset) : preset;
    const normalized = PresetSchema.omit({ id: true, order: true }).parse(input);
    return this.storageOperation("adding a preset", () =>
      this.database.transaction(
        "rw",
        this.database.presets.table,
        this.database.presetsOrdering.table,
        async () => {
          const order = ordering.length;
          const id = await this.database.presets.add(key, normalized);

          await this.reorderPresets(key, [...ordering, id]);

          return { ...normalized, order, id };
        }
      )
    );
  }

  private async reorderPresets(key: Key, ordering: number[]) {
    await this.ready();
    validatePresetOrdering(ordering, await this.database.presets.getIds(key));
    await this.storageOperation("saving preset order", () =>
      this.database.presetsOrdering.set(key, ordering)
    );
  }

  public async getBookmarks() {
    await this.ready();
    return this.trackRead("bookmark list", () => this.database.bookmarks.get());
  }

  public async addBookmark(bookmark: Omit<Bookmark, "createdAt"> | string) {
    await this.ready();
    const input = typeof bookmark === "string" ? JSON.parse(bookmark) : bookmark;
    if (
      typeof input !== "object" ||
      input === null ||
      typeof input.title !== "string" ||
      typeof input.url !== "string" ||
      !(typeof input.preview === "string" ||
        (typeof input.preview === "object" && input.preview !== null)) ||
      typeof input.pageType !== "string"
    ) {
      throw new Error("Invalid bookmark data");
    }
    const createdAt = new Date().toISOString();
    await this.trackWrite("bookmark add", () =>
      this.database.bookmarks.add({ ...input, createdAt })
    );
  }

  public async deleteBookmark(url: string) {
    await this.ready();
    await this.trackWrite("bookmark delete", () =>
      this.database.bookmarks.delete(url)
    );
  }

  public async getActiveProfile() {
    await this.ready();
    return this.trackRead("active profile read", () =>
      this.database.profiles.getActive()
    );
  }

  public async ensureActiveProfile() {
    await this.ready();
    const profiles = await this.trackRead("profile list", () =>
      this.database.profiles.get()
    );
    const activeProfiles = profiles.filter((profile) => profile.active);
    if (activeProfiles.length === 1) return activeProfiles[0];

    const profile =
      activeProfiles[0] ??
      profiles[0] ??
      (await this.trackWrite("guest profile create", () =>
        this.database.profiles.addGuest()
      ));
    await this.trackWrite("profile activation", () =>
      this.database.profiles.setActive(profile.id)
    );
    this.health.set("activeProfile", "healthy", "Active profile is available");
    return { ...profile, active: true };
  }

  public async getProfiles() {
    await this.ready();
    return this.trackRead("profile list", () => this.database.profiles.get());
  }

  public async addGuestProfile() {
    await this.ready();
    return this.trackWrite("guest profile create", () =>
      this.database.profiles.addGuest()
    );
  }

  public async deleteGuestProfile(id: number) {
    await this.ready();
    const profile = (await this.trackRead("profile list", () =>
      this.database.profiles.get()
    )).find(
      (entry) => entry.id === id
    );
    if (!profile || profile.id >= 0) {
      throw new Error("Guest profile not found");
    }
    await this.trackWrite("profile delete backup", () =>
      this.database.createBackup(id, undefined, "profile-delete")
    );
    await this.trackWrite("profile delete", () =>
      this.database.removeProfileData(id)
    );
    await this.ensureActiveProfile();
    return this.database.profiles.get();
  }

  public async setActiveProfile(id: number) {
    await this.ready();
    const profiles = await this.trackRead("profile list", () =>
      this.database.profiles.get()
    );
    if (!profiles.some((profile) => profile.id === id)) {
      throw new Error("Profile not found");
    }
    await this.trackWrite("profile activation", () =>
      this.database.profiles.setActive(id)
    );
  }
}

const backendService = createService({
  context: BackendService,
  namespace: "BackendService",
  heartbeatTimeout: import.meta.env.SERVICE_TIMEOUT,
});

namespace backendService {
  export type Instance = ProxiedObject<BackendService>;
}

export default backendService;
