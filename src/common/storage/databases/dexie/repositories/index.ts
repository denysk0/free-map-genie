import { Dexie, type Transaction } from "dexie";
import { nanoid } from "nanoid";
import { countGamesRecords } from "@/common/storage/count";

import { LocationsRepositoryV1 } from "./locations";
import { CategoriesRepositoryV1 } from "./categories";
import { PresetsRepositoryV1 } from "./presets";
import { PresetsOrderingRepositoryV1 } from "./presetsOrdering";
import { NotesRepositoryV1 } from "./notes";
import { BookmarksRepositoryV1 } from "./bookmarks";
import { ProfilesRepositoryV1 } from "./profiles";
import { BackupsRepositoryV1 } from "./backups";
import type { UserData } from "@/common/storage/format";

const legacyLocationsIndex = "[id+user_id], [game_id+user_id], user_id";
const legacyCategoriesIndex = "[id+user_id], [game_id+user_id], user_id";
const FORMAT_VERSION = 3 as const;
const SCHEMA_VERSION = 4 as const;

export {
  LocationsRepositoryV1,
  CategoriesRepositoryV1,
  PresetsRepositoryV1,
  PresetsOrderingRepositoryV1,
  NotesRepositoryV1,
  BookmarksRepositoryV1,
  ProfilesRepositoryV1,
  BackupsRepositoryV1,
};

export type { LocationModelV1 } from "./locations";
export type { CategoryModelV1 } from "./categories";
export type { PresetModelV1 } from "./presets";
export type { PresetOrderModelV1 } from "./presetsOrdering";
export type { NoteModelV1 } from "./notes";
export type { BookmarkModelV1 } from "./bookmarks";
export type { ProfileModelV1 } from "./profiles";
export type { BackupModelV1, BackupOperation } from "./backups";

import type { LocationModelV1 } from "./locations";
import type { CategoryModelV1 } from "./categories";
import type { PresetModelV1 } from "./presets";
import type { PresetOrderModelV1 } from "./presetsOrdering";
import type { NoteModelV1 } from "./notes";
import type { BackupModelV1 } from "./backups";

export class Repositories {
  private readonly dexie: Dexie;

  public readonly locations: LocationsRepositoryV1;
  public readonly categories: CategoriesRepositoryV1;
  public readonly presets: PresetsRepositoryV1;
  public readonly presetsOrdering: PresetsOrderingRepositoryV1;
  public readonly notes: NotesRepositoryV1;
  public readonly bookmarks: BookmarksRepositoryV1;
  public readonly profiles: ProfilesRepositoryV1;
  public readonly backups: BackupsRepositoryV1;

  public constructor(dexie: Dexie) {
    this.dexie = dexie;

    this.locations = new LocationsRepositoryV1(dexie);
    this.categories = new CategoriesRepositoryV1(dexie);
    this.presets = new PresetsRepositoryV1(dexie);
    this.presetsOrdering = new PresetsOrderingRepositoryV1(dexie);
    this.notes = new NotesRepositoryV1(dexie);
    this.bookmarks = new BookmarksRepositoryV1(dexie);
    this.profiles = new ProfilesRepositoryV1(dexie);
    this.backups = new BackupsRepositoryV1(dexie);

    this.prepareStores();
  }

  private prepareStores() {
    this.dexie.version(1).stores({
      locations: legacyLocationsIndex,
      categories: legacyCategoriesIndex,
      presets: this.presets.index,
      presetsOrdering: this.presetsOrdering.index,
      notes: this.notes.index,
      bookmarks: this.bookmarks.index,
      profiles: this.profiles.index,
    });

    this.dexie
      .version(2)
      .stores({
        locations: legacyLocationsIndex,
        categories: legacyCategoriesIndex,
        locations_v2: this.locations.index,
        categories_v2: this.categories.index,
        presets: this.presets.index,
        presetsOrdering: this.presetsOrdering.index,
        notes: this.notes.index,
        bookmarks: this.bookmarks.index,
        profiles: this.profiles.index,
      })
      .upgrade(async (tx) => {
        await this.copyLegacyStore(tx, "locations", this.locations.tableName);
        await this.copyLegacyStore(tx, "categories", this.categories.tableName);
      });

    this.dexie.version(3).stores({
      locations: legacyLocationsIndex,
      categories: legacyCategoriesIndex,
      locations_v2: this.locations.index,
      categories_v2: this.categories.index,
      presets: this.presets.index,
      presetsOrdering: this.presetsOrdering.index,
      notes: this.notes.index,
      bookmarks: this.bookmarks.index,
      profiles: this.profiles.index,
      backups: this.backups.index,
    });

    this.dexie
      .version(4)
      .stores({
        locations: legacyLocationsIndex,
        categories: legacyCategoriesIndex,
        locations_v2: this.locations.index,
        categories_v2: this.categories.index,
        presets: this.presets.index,
        presetsOrdering: this.presetsOrdering.index,
        notes: this.notes.index,
        bookmarks: this.bookmarks.index,
        profiles: this.profiles.index,
        backups: this.backups.index,
      })
      .upgrade(async (tx) => {
        await this.createSchemaBackup(tx);
      });
  }

  private async copyLegacyStore(
    tx: Transaction,
    from: string,
    to: string
  ) {
    const target = tx.table(to);
    if ((await target.count()) > 0) return;

    const records = await tx.table(from).toArray();
    if (records.length > 0) {
      await target.bulkPut(records);
    }
  }

  private async createSchemaBackup(tx: Transaction) {
    const [
      locations,
      categories,
      presets,
      presetsOrdering,
      notes,
      backups,
    ] = await Promise.all([
      tx.table<LocationModelV1>(this.locations.tableName).toArray(),
      tx.table<CategoryModelV1>(this.categories.tableName).toArray(),
      tx.table<PresetModelV1>(this.presets.tableName).toArray(),
      tx.table<PresetOrderModelV1>(this.presetsOrdering.tableName).toArray(),
      tx.table<NoteModelV1>(this.notes.tableName).toArray(),
      tx.table<BackupModelV1>(this.backups.tableName).toArray(),
    ]);

    if (
      backups.some((backup) => backup.operation === "schema-upgrade") ||
      (locations.length === 0 &&
        categories.length === 0 &&
        presets.length === 0 &&
        presetsOrdering.length === 0 &&
        notes.length === 0)
    ) {
      return;
    }

    const gamesByUser = new Map<number, Record<string, UserData>>();
    const getGame = (userId: number, gameId: number) => {
      let games = gamesByUser.get(userId);
      if (!games) {
        games = {};
        gamesByUser.set(userId, games);
      }
      if (!games[gameId]) {
        games[gameId] = {
          locations: {},
          trackedCategoryIds: [],
          presets: [],
          presetOrdering: [],
          notes: [],
        };
      }
      return games[gameId];
    };

    for (const location of locations) {
      getGame(location.user_id, location.game_id).locations[location.id] = true;
    }
    for (const category of categories) {
      getGame(category.user_id, category.game_id).trackedCategoryIds.push(category.id);
    }
    for (const preset of presets) {
      getGame(preset.user_id, preset.game_id).presets.push(
        PresetsRepositoryV1.asPreset(preset)
      );
    }
    presetsOrdering.sort((a, b) => a.order - b.order);
    for (const ordering of presetsOrdering) {
      getGame(ordering.user_id, ordering.game_id).presetOrdering.push(ordering.id);
    }
    for (const note of notes) {
      getGame(note.user_id, note.game_id).notes.push(
        NotesRepositoryV1.asNote(note)
      );
    }

    const createdAt = new Date().toISOString();
    const records = await Promise.all(
      Array.from(gamesByUser.entries()).map(async ([userId, games]) => ({
        id: nanoid(21),
        createdAt,
        operation: "schema-upgrade" as const,
        userId,
        gameIds: Object.keys(games).map(Number),
        recordCount: countGamesRecords(games),
        checksum: await this.createChecksum(games),
        formatVersion: FORMAT_VERSION,
        schemaVersion: SCHEMA_VERSION - 1,
        extensionVersion: import.meta.env.PKG_VERSION,
        games,
      }))
    );

    if (records.length > 0) {
      await tx.table<BackupModelV1>(this.backups.tableName).bulkAdd(records);
    }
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

  private async createChecksum(value: unknown) {
    const content = new TextEncoder().encode(this.serialize(value));
    const digest = await crypto.subtle.digest("SHA-256", content);
    return Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0")
    ).join("");
  }
}
