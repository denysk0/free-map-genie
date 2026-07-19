import Dexie from "dexie";
import { nanoid } from "nanoid";
import async from "@/common/async";
import { countGamesRecords } from "@/common/storage/count";
import { UserDataSchema } from "@/common/storage/format";

import { Repositories } from "./repositories";
import { ExportHelper } from "./exportHelper";
import { isSafeOpenRetryError, normalizeStorageError } from "./errors";

import type { Database } from "../database";
import type { Key } from "../../key";
import type { UserData } from "../../format";
import type {
  BackupModelV1,
  BackupOperation,
} from "./repositories";

const FORMAT_VERSION = 3 as const;
const SCHEMA_VERSION = 4 as const;

export class DexieDatabase implements Database {
  private readonly dexie = new Dexie("fmg:database");
  private openPromise?: Promise<void>;

  private readonly repositories = new Repositories(this.dexie);
  private readonly exportHelper = new ExportHelper(this.repositories);

  public constructor() {
    this.dexie.on("blocked", () => {
      logger.warn("Database open is blocked by another extension context.");
    });
    this.dexie.on("versionchange", () => {
      logger.warn("Database version changed in another extension context.");
      this.dexie.close({ disableAutoOpen: false });
      this.openPromise = undefined;
    });
    this.dexie.on("close", () => {
      this.openPromise = undefined;
    });
  }

  public get locations() {
    return this.repositories.locations;
  }

  public get categories() {
    return this.repositories.categories;
  }

  public get presets() {
    return this.repositories.presets;
  }

  public get presetsOrdering() {
    return this.repositories.presetsOrdering;
  }

  public get notes() {
    return this.repositories.notes;
  }

  public get bookmarks() {
    return this.repositories.bookmarks;
  }

  public get profiles() {
    return this.repositories.profiles;
  }

  public get backups() {
    return this.repositories.backups;
  }

  public get transaction() {
    return this.dexie.transaction.bind(this.dexie);
  }

  public async open() {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        if (this.dexie.isOpen()) return;
        if (!this.openPromise) {
          this.openPromise = this.dexie.open().then(() => undefined);
          this.openPromise.catch(() => {
            this.openPromise = undefined;
          });
        }
        await this.openPromise;
        return;
      } catch (error) {
        this.openPromise = undefined;
        if (attempt === 0 && isSafeOpenRetryError(error)) {
          this.dexie.close({ disableAutoOpen: false });
          continue;
        }
        throw normalizeStorageError(error, "opening the database");
      }
    }
  }

  public async close() {
    this.dexie.close({ disableAutoOpen: true });
    this.openPromise = undefined;
  }

  public async hasData(key: Key) {
    return async.some([
      this.locations.has(key),
      this.categories.has(key),
      this.presets.has(key),
      this.presetsOrdering.has(key),
      this.notes.has(key),
    ]);
  }

  public async getData(key: Key) {
    const [locations, trackedCategoryIds, presets, presetOrdering, notes] =
      await Promise.all([
        this.locations.getChecklist(key),
        this.categories.get(key),
        this.presets.get(key),
        this.presetsOrdering.get(key),
        this.notes.get(key),
      ]);

    return {
      locations,
      trackedCategoryIds,
      presets,
      presetOrdering,
      notes,
    };
  }

  public async setData(key: Key, data: UserData) {
    try {
      await this.dexie.transaction(
        "rw",
        this.locations.table,
        this.categories.table,
        this.presets.table,
        this.presetsOrdering.table,
        this.notes.table,
        async () => {
          const locationIds = Object.keys(data.locations).map(Number);

          await Promise.all([
            this.locations.set(key, locationIds),
            this.categories.set(key, data.trackedCategoryIds),
            this.setPresets(key, data.presets, data.presetOrdering),
            this.notes.set(key, data.notes),
          ]);
        }
      );
    } catch (error) {
      throw normalizeStorageError(error, "saving game data");
    }
  }

  private async setPresets(
    key: Key,
    presets: Omit<MG.Preset, "order">[],
    ordering: number[]
  ) {
    const ids = await this.presets.set(key, presets);
    logger.debug(
      "Preset IDs after set:",
      ids,
      ordering,
      ordering.map((id) => ids[presets.findIndex((p) => p.id === id)] ?? id)
    );
    await this.presetsOrdering.set(
      key,
      ordering.map((id) => ids[presets.findIndex((p) => p.id === id)] ?? id)
    );
  }

  public async removeData(key: Key) {
    try {
      await this.dexie.transaction(
        "rw",
        this.locations.table,
        this.categories.table,
        this.presets.table,
        this.presetsOrdering.table,
        this.notes.table,
        async () => {
          await Promise.all([
            this.locations.clear(key),
            this.categories.clear(key),
            this.presets.clear(key),
            this.presetsOrdering.clear(key),
            this.notes.clear(key),
          ]);
        }
      );
    } catch (error) {
      throw normalizeStorageError(error, "clearing game data");
    }
  }

  public async removeProfileData(userId: number) {
    try {
      await this.dexie.transaction(
        "rw",
        [
          this.locations.table,
          this.categories.table,
          this.presets.table,
          this.presetsOrdering.table,
          this.notes.table,
          this.profiles.table,
        ],
        async () => {
          await Promise.all([
            this.locations.table.where({ user_id: userId }).delete(),
            this.categories.table.where({ user_id: userId }).delete(),
            this.presets.table.where({ user_id: userId }).delete(),
            this.presetsOrdering.table.where({ user_id: userId }).delete(),
            this.notes.table.where({ user_id: userId }).delete(),
          ]);
          await this.profiles.deleteGuest(userId);
        }
      );
    } catch (error) {
      throw normalizeStorageError(error, "deleting a guest profile");
    }
  }

  public async import(userId: number, games: Record<Id, UserData>) {
    const validatedGames = this.validateGames(games);
    try {
      await this.dexie.transaction(
        "rw",
        this.locations.table,
        this.categories.table,
        this.presets.table,
        this.presetsOrdering.table,
        this.notes.table,
        async () => {
          for (const [gameId, data] of Object.entries(validatedGames)) {
            const key = {
              gameId: Number(gameId),
              userId,
            };
            await this.setData(key, data);
          }
        }
      );
    } catch (error) {
      throw normalizeStorageError(error, "importing game data");
    }
  }

  public async selfTest() {
    await this.open();
    const id = `diagnostic:${nanoid(21)}`;
    const checksum = await this.checksum({});
    try {
      await this.dexie.transaction("rw", this.backups.table, async () => {
        const record: BackupModelV1 = {
          id,
          createdAt: new Date().toISOString(),
          operation: "restore",
          userId: 0,
          gameIds: [],
          recordCount: 0,
          checksum,
          formatVersion: FORMAT_VERSION,
          schemaVersion: SCHEMA_VERSION,
          extensionVersion: import.meta.env.PKG_VERSION,
          games: {},
        };
        await this.backups.table.add(record);
        const stored = await this.backups.table.get(id);
        if (stored?.id !== id) throw new Error("Storage self-test read failed");
        await this.backups.table.delete(id);
      });
      return true;
    } catch (error) {
      throw normalizeStorageError(error, "running the storage self-test");
    }
  }

  public async importMapgenie(key: Key, user: MG.Api.UserFull) {
    await this.setData(key, this.createMapgenieImport(user));
  }

  public async export(userId: number, gameId?: number) {
    return this.exportHelper.export(userId, gameId);
  }

  private serialize(value: unknown): string {
    if (Array.isArray(value)) {
      return `[${value.map((item) => this.serialize(item)).join(",")}]`;
    }
    if (typeof value === "object" && value !== null) {
      const entries = Object.entries(value).sort(([a], [b]) =>
        a.localeCompare(b)
      );
      return `{${entries
        .map(
          ([key, item]) =>
            `${JSON.stringify(key)}:${this.serialize(item)}`
        )
        .join(",")}}`;
    }
    return JSON.stringify(value) ?? "null";
  }

  private async checksum(value: unknown) {
    const content = new TextEncoder().encode(this.serialize(value));
    const digest = await crypto.subtle.digest("SHA-256", content);
    return Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0")
    ).join("");
  }

  private createMapgenieImport(user: MG.Api.UserFull) {
    return this.validateUserData({
      locations: Object.fromEntries(user.locations.map((locId) => [locId, true])),
      trackedCategoryIds: user.tracked_category_ids,
      notes: user.notes,
      presetOrdering: [],
      presets: [],
    });
  }

  private recordCount(games: Record<string, UserData>) {
    return countGamesRecords(games);
  }

  private validateUserData(value: unknown): UserData {
    return UserDataSchema.parse(value);
  }

  private validateGames(games: Record<string, UserData>) {
    return Object.fromEntries(
      Object.entries(games).map(([gameId, data]) => {
        if (!Number.isSafeInteger(Number(gameId)) || Number(gameId) <= 0) {
          throw new Error("Invalid backup game ID");
        }
        return [gameId, this.validateUserData(data)];
      })
    ) as Record<string, UserData>;
  }

  public async createBackup(
    userId: number,
    gameIds: number[] | undefined,
    operation: BackupOperation
  ) {
    await this.open();
    const exported = await this.export(userId);
    const games = this.validateGames(
      gameIds
        ? Object.fromEntries(
            gameIds
              .filter((gameId) => exported[String(gameId)] !== undefined)
              .map((gameId) => [gameId, exported[String(gameId)]])
          )
        : exported
    );
    const backup: BackupModelV1 = {
      id: nanoid(21),
      createdAt: new Date().toISOString(),
      operation,
      userId,
      gameIds: Object.keys(games).map(Number),
      recordCount: this.recordCount(games),
      checksum: await this.checksum(games),
      formatVersion: FORMAT_VERSION,
      schemaVersion: SCHEMA_VERSION,
      extensionVersion: import.meta.env.PKG_VERSION,
      games,
    };
    try {
      await this.backups.table.add(backup);
    } catch (error) {
      throw normalizeStorageError(error, "creating a backup");
    }
    return this.getVerifiedBackup(backup.id);
  }

  public async getVerifiedBackup(id: string) {
    await this.open();
    const backup = await this.backups.table.get(id);
    if (
      !backup ||
      backup.formatVersion !== FORMAT_VERSION ||
      backup.schemaVersion > SCHEMA_VERSION
    ) {
      throw new Error("Backup not found or unsupported");
    }
    const games = this.validateGames(backup.games);
    if (backup.recordCount !== this.recordCount(games)) {
      throw new Error("Backup record count mismatch");
    }
    if (backup.checksum !== (await this.checksum(games))) {
      throw new Error("Backup checksum mismatch");
    }
    return { ...backup, games };
  }

  public async listBackups(userId: number) {
    await this.open();
    return this.backups.list(userId);
  }
}
