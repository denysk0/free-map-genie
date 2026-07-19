import { AbstractRepository } from "./abstract";

import type { Key } from "../../../key";

export interface PresetModelV1 {
  id: number;
  game_id: number;
  user_id: number;
  title: string;
  categories: number[];
}

export type PresetInsertModelV1 = Omit<
  PresetModelV1,
  "id" | "game_id" | "user_id"
>;

export class PresetsRepositoryV1 extends AbstractRepository<
  PresetModelV1,
  number,
  Omit<PresetModelV1, "id">
> {
  public readonly tableName = "presets";
  public readonly index = "++id, [game_id+user_id], user_id";

  public async add(key: Key, preset: PresetInsertModelV1) {
    return this.table.add({
      title: preset.title,
      categories: preset.categories,
      game_id: key.gameId,
      user_id: key.userId,
    });
  }

  public async has(key: Key) {
    return this.table
      .where({ game_id: key.gameId, user_id: key.userId })
      .count()
      .then((count) => count > 0);
  }

  public async set(
    key: Key,
    presets: (PresetInsertModelV1 & { id?: number })[]
  ) {
    return this.dexie.transaction("rw", this.table, async () => {
      await this.clear(key);
      return this.table.bulkAdd(
        presets.map(({ id: _, ...preset }) => ({
          ...preset,
          game_id: key.gameId,
          user_id: key.userId,
        })),
        { allKeys: true }
      );
    });
  }

  public async deleteForKey(key: Key, id: number) {
    const preset = await this.table.get(id);
    if (!preset) return;
    if (preset.game_id !== key.gameId || preset.user_id !== key.userId) {
      throw new Error("Preset does not belong to the active profile");
    }
    await this.table.delete(id);
  }

  public async clear(key: Key) {
    await this.table
      .where({ game_id: key.gameId, user_id: key.userId })
      .delete();
  }

  public async get(key: Key) {
    return this.table
      .where({ game_id: key.gameId, user_id: key.userId })
      .toArray()
      .then((presets) => presets.map((preset) => this.asPreset(preset)));
  }

  public async getIds(key: Key) {
    return this.table
      .where({ game_id: key.gameId, user_id: key.userId })
      .primaryKeys();
  }

  public asPreset(model: PresetModelV1): Omit<MG.Preset, "order"> {
    return PresetsRepositoryV1.asPreset(model);
  }

  public static asPreset(model: PresetModelV1): Omit<MG.Preset, "order"> {
    return {
      id: model.id,
      title: model.title,
      categories: model.categories,
    };
  }
}
