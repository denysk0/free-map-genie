import {
  LegacyMigrationSnapshotSchema,
  checksumComparableMigrationData,
  normalizeMigratedUserData,
} from "./migration";
import { countUserDataRecords } from "./count";

import type { Key } from "./key";
import type { UserData } from "./format";
import type { BackupOperation } from "./databases/dexie/repositories";

const MigrationStorageKey = "fmg.migrations";

interface MigrationCompletion {
  backupId: string;
  checksum: string;
  completedAt: string;
  domain: string;
  gameId: number;
  legacyUserId: number;
  recordCount: number;
  source: string;
  userId: number;
}

interface MigrationDatabase {
  createBackup: (
    userId: number,
    gameIds: number[] | undefined,
    operation: BackupOperation
  ) => Promise<{ id: string }>;
  export: (userId: number, gameId?: number) => Promise<Record<string, UserData>>;
  import: (userId: number, games: Record<number, UserData>) => Promise<void>;
  removeData: (key: Key) => Promise<void>;
}

interface MigrationStateStore {
  get: (key: string) => Promise<Record<string, unknown>>;
  set: (value: Record<string, unknown>) => Promise<void>;
}

export class Migrator {
  public constructor(
    private readonly database: MigrationDatabase,
    private readonly state: MigrationStateStore = browser.storage.local
  ) {}

  private normalizeDomain(domain: string) {
    try {
      return new URL(domain).host.toLowerCase();
    } catch {
      return new URL(`https://${domain}`).host.toLowerCase();
    }
  }

  private storageKey(domain: string, key: Key) {
    return `${key.userId}:${key.gameId}:${this.normalizeDomain(domain)}`;
  }

  private async readCompletionMap() {
    const data = await this.state.get(MigrationStorageKey);
    const value = data?.[MigrationStorageKey];
    return typeof value === "object" && value !== null ? value as Record<string, MigrationCompletion> : {};
  }

  private async readCompletion(domain: string, key: Key) {
    const records = await this.readCompletionMap();
    return records[this.storageKey(domain, key)] ?? null;
  }

  private async writeCompletion(domain: string, key: Key, completion: MigrationCompletion) {
    const records = await this.readCompletionMap();
    records[this.storageKey(domain, key)] = completion;
    await this.state.set({ [MigrationStorageKey]: records });
  }

  private async rollback(key: Key, previous: UserData | null) {
    if (previous) {
      await this.database.import(key.userId, { [key.gameId]: previous });
      return;
    }
    await this.database.removeData(key);
  }

  private async snapshotMatches(value: UserData, checksum: string, recordCount: number) {
    return (
      countUserDataRecords(value) === recordCount &&
      (await checksumComparableMigrationData(value)) === checksum
    );
  }

  public async migrate(domain: string, key: Key, snapshot: unknown): Promise<void> {
    if (snapshot === null || snapshot === undefined) {
      return;
    }

    const legacy = LegacyMigrationSnapshotSchema.parse(snapshot);
    const normalized = normalizeMigratedUserData(legacy.data);
    const sourceRecordCount = countUserDataRecords(normalized);
    const sourceChecksum = await checksumComparableMigrationData(normalized);

    if (
      sourceRecordCount !== legacy.recordCount ||
      sourceChecksum !== legacy.checksum
    ) {
      throw new Error("Legacy migration payload verification failed");
    }

    const completion = await this.readCompletion(domain, key);
    if (
      completion &&
      completion.checksum === sourceChecksum &&
      completion.recordCount === sourceRecordCount
    ) {
      return;
    }

    const exported = await this.database.export(key.userId, key.gameId);
    const previous = exported[String(key.gameId)] ?? null;

    if (previous && (await this.snapshotMatches(previous, sourceChecksum, sourceRecordCount))) {
      const backup = await this.database.createBackup(key.userId, [key.gameId], "migration");
      await this.writeCompletion(domain, key, {
        backupId: backup.id,
        checksum: sourceChecksum,
        completedAt: new Date().toISOString(),
        domain: this.normalizeDomain(domain),
        gameId: key.gameId,
        legacyUserId: legacy.legacyUserId,
        recordCount: sourceRecordCount,
        source: legacy.source,
        userId: key.userId,
      });
      return;
    }

    if (previous) {
      return;
    }

    try {
      await this.database.import(key.userId, { [key.gameId]: normalized });

      const imported = (await this.database.export(key.userId, key.gameId))[String(key.gameId)];
      if (!imported) {
        throw new Error("Migrated data was not saved");
      }

      if (!(await this.snapshotMatches(imported, sourceChecksum, sourceRecordCount))) {
        throw new Error("Migrated data verification failed");
      }

      const backup = await this.database.createBackup(key.userId, [key.gameId], "migration");
      await this.writeCompletion(domain, key, {
        backupId: backup.id,
        checksum: sourceChecksum,
        completedAt: new Date().toISOString(),
        domain: this.normalizeDomain(domain),
        gameId: key.gameId,
        legacyUserId: legacy.legacyUserId,
        recordCount: sourceRecordCount,
        source: legacy.source,
        userId: key.userId,
      });
    } catch (error) {
      try {
        await this.rollback(key, previous);
      } catch (rollbackError) {
        const failure =
          error instanceof Error ? error.message : "Legacy migration failed";
        const rollbackFailure =
          rollbackError instanceof Error
            ? rollbackError.message
            : "Legacy migration rollback failed";
        throw new Error(`${failure}. ${rollbackFailure}.`);
      }
      throw error;
    }
  }
}
