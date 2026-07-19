import assert from "node:assert/strict";
import test from "node:test";

import { Key } from "../../src/common/storage/key";
import { Migrator } from "../../src/common/storage/migrator";
import {
  buildLocalStorageV1Migration,
  buildLocalStorageV2Migration,
  summarizeMigrationData,
  type LegacyMigrationSnapshot,
} from "../../src/common/storage/migration";
import type { UserData } from "../../src/common/storage/format";

const createSourceData = (): UserData => ({
  locations: { 11: true, 12: true },
  trackedCategoryIds: [7, 8],
  presets: [{ id: 5, title: "Route", categories: [3, 1, 3] }],
  presetOrdering: [5],
  notes: [
    {
      id: "legacy-note",
      title: "Door",
      description: "Side entrance",
      color: "red",
      latitude: 1,
      longitude: 2,
      category: null,
      user_id: 0,
      map_id: 44,
      created_at: "2026-07-19T08:00:00.000Z",
    },
  ],
});

const createSnapshot = async (
  data: UserData = createSourceData()
): Promise<LegacyMigrationSnapshot> => {
  const summary = await summarizeMigrationData(data);
  return {
    domain: "mapgenie.io",
    gameId: 20,
    legacyUserId: 0,
    source: "indexeddb",
    recordCount: summary.recordCount,
    checksum: summary.checksum,
    data: summary.data,
  };
};

class MemoryState {
  public value: Record<string, unknown> = {};

  public async get(key: string) {
    return { [key]: this.value[key] };
  }

  public async set(value: Record<string, unknown>) {
    Object.assign(this.value, value);
  }
}

class FakeDatabase {
  public readonly backups: string[] = [];
  public games: Record<string, UserData> = {};
  public imports = 0;
  public removals = 0;
  public rewriteIds = true;
  public corruptImport = false;
  public failBackup = false;

  public constructor(seed?: Record<string, UserData>) {
    this.games = { ...(seed ?? {}) };
  }

  public async createBackup() {
    if (this.failBackup) {
      throw new Error("backup failed");
    }
    const id = `backup-${this.backups.length + 1}`;
    this.backups.push(id);
    return { id };
  }

  public async export(_userId: number, gameId?: number) {
    if (gameId === undefined) {
      return { ...this.games };
    }
    const game = this.games[String(gameId)];
    return game ? { [gameId]: game } : {};
  }

  public async import(_userId: number, games: Record<number, UserData>) {
    this.imports += 1;
    for (const [gameId, data] of Object.entries(games)) {
      if (this.corruptImport) {
        this.games[gameId] = {
          ...data,
          notes: [],
        };
        continue;
      }

      if (!this.rewriteIds) {
        this.games[gameId] = structuredClone(data);
        continue;
      }

      const presets = data.presets.map((preset, index) => ({
        ...preset,
        id: index + 1000,
      }));
      const presetIds = new Map(
        data.presets.map((preset, index) => [preset.id, presets[index].id] as const)
      );

      this.games[gameId] = {
        locations: structuredClone(data.locations),
        trackedCategoryIds: [...data.trackedCategoryIds],
        presets,
        presetOrdering: data.presetOrdering
          .map((id) => presetIds.get(id))
          .filter((id): id is number => id !== undefined),
        notes: data.notes.map((note, index) => ({
          ...note,
          id: `note-${index + 1}`,
          user_id: 7,
        })),
      };
    }
  }

  public async removeData(key: Key) {
    this.removals += 1;
    delete this.games[String(key.gameId)];
  }
}

test("migrates legacy data, verifies the import, and stores a completion marker", async () => {
  const state = new MemoryState();
  const database = new FakeDatabase();
  const migrator = new Migrator(database, state);

  await migrator.migrate("mapgenie.io", new Key(20, 7), await createSnapshot());

  assert.equal(database.imports, 1);
  assert.deepEqual(Object.keys(database.games), ["20"]);
  assert.deepEqual(database.backups, ["backup-1"]);
  const records = state.value["fmg.migrations"] as Record<string, { backupId: string }>;
  assert.equal(records["7:20:mapgenie.io"].backupId, "backup-1");
});

test("rolls back the destination when verification fails", async () => {
  const state = new MemoryState();
  const database = new FakeDatabase();
  database.corruptImport = true;
  const migrator = new Migrator(database, state);

  await assert.rejects(
    migrator.migrate("mapgenie.io", new Key(20, 7), await createSnapshot()),
    /verification failed/
  );

  assert.equal(database.removals, 1);
  assert.deepEqual(database.games, {});
  assert.equal(state.value["fmg.migrations"], undefined);
});

test("allows retry after a rolled back failure", async () => {
  const state = new MemoryState();
  const database = new FakeDatabase();
  const migrator = new Migrator(database, state);

  database.corruptImport = true;
  await assert.rejects(
    migrator.migrate("mapgenie.io", new Key(20, 7), await createSnapshot())
  );

  database.corruptImport = false;
  await migrator.migrate("mapgenie.io", new Key(20, 7), await createSnapshot());

  assert.equal(database.imports, 2);
  assert.deepEqual(database.backups, ["backup-1"]);
  assert.deepEqual(Object.keys(database.games), ["20"]);
});

test("does not duplicate migrated data after completion", async () => {
  const state = new MemoryState();
  const database = new FakeDatabase();
  const migrator = new Migrator(database, state);
  const snapshot = await createSnapshot();

  await migrator.migrate("mapgenie.io", new Key(20, 7), snapshot);
  await migrator.migrate("mapgenie.io", new Key(20, 7), snapshot);

  assert.equal(database.imports, 1);
  assert.deepEqual(database.backups, ["backup-1"]);
});

test("normalizes legacy v2 localStorage presets and drops demo ordering references", () => {
  const data = buildLocalStorageV2Migration([
    {
      locationIds: [2, 1],
      categoryIds: [8, 7, 8],
      presets: [{ id: 5, title: "Loot", categories: [4, 3, 4], order: 1 }],
      presetOrder: [-1, 5],
      notes: [
        {
          id: "n1",
          title: "Chest",
          description: "Inside",
          color: null,
          latitude: 1,
          longitude: 2,
          category: null,
          user_id: 0,
          map_id: 44,
        },
      ],
    },
  ]);

  assert.deepEqual(data.locations, { 1: true, 2: true });
  assert.deepEqual(data.trackedCategoryIds, [7, 8]);
  assert.deepEqual(data.presets, [{ id: 5, title: "Loot", categories: [3, 4] }]);
  assert.deepEqual(data.presetOrdering, [5]);
  assert.equal(data.notes[0].created_at, "1970-01-01T00:00:00.000Z");
});

test("normalizes legacy v1 localStorage presets", () => {
  const data = buildLocalStorageV1Migration({
    sharedData: {
      locations: {
        9: true,
        3: true,
      },
    },
    mapData: {
      44: {
        categories: {
          12: true,
          13: true,
        },
        presets: {
          custom: {
            id: 7,
            title: "Boss",
            categories: [9, 8, 9],
          },
        },
        presets_order: [7, -2],
      },
    },
  });

  assert.deepEqual(data.locations, { 3: true, 9: true });
  assert.deepEqual(data.trackedCategoryIds, [12, 13]);
  assert.deepEqual(data.presets, [{ id: 7, title: "Boss", categories: [8, 9] }]);
  assert.deepEqual(data.presetOrdering, [7]);
});
