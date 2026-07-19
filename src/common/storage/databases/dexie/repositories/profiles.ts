import { AbstractRepository } from "./abstract";

import type { Profile } from "@/common/profile";

export interface ProfileModelV1 {
  name: string;
  id: number;
  active: number;
}

export class ProfilesRepositoryV1 extends AbstractRepository<
  ProfileModelV1,
  number
> {
  public readonly tableName = "profiles";
  public readonly index = "id, active";

  public async clear() {
    await this.table.clear();
  }

  public async get() {
    return this.table
      .orderBy("id")
      .reverse()
      .toArray()
      .then((profiles) => profiles.map((profile) => this.asProfile(profile)));
  }

  private async getNextGuestId() {
    const profiles = await this.table.where("id").below(0).toArray();
    const backups = await this.dexie
      .table<{ userId: number }>("backups")
      .toArray();
    const usedIds = [
      ...profiles.map((profile) => profile.id),
      ...backups.map((backup) => backup.userId).filter((id) => id < 0),
    ];
    return usedIds.length === 0 ? -1 : Math.min(...usedIds) - 1;
  }

  public async addGuest() {
    const backups = this.dexie.table("backups");
    return this.dexie.transaction("rw", [this.table, backups], async () => {
      const newId = await this.getNextGuestId();
      const name = `Guest ${-newId}`;
      const activeProfile = await this.table.where({ active: 1 }).first();
      const profile = { name, id: newId, active: activeProfile ? 0 : 1 };
      await this.table.add(profile);
      return this.asProfile(profile);
    });
  }

  public async deleteGuest(id: number) {
    if (!Number.isSafeInteger(id) || id >= 0) {
      throw new Error("Only guest profiles can be deleted");
    }
    const profile = await this.table.get(id);
    if (!profile) throw new Error("Guest profile not found");
    await this.table.delete(id);
  }

  public async replaceUser(id: number, name: string) {
    if (!Number.isSafeInteger(id) || id < 0) {
      throw new Error("Invalid account profile ID");
    }

    await this.dexie.transaction("rw", this.table, async () => {
      const [existing, activeProfiles] = await Promise.all([
        this.table.get(id),
        this.table.where({ active: 1 }).toArray(),
      ]);
      const activeId = existing?.active ? id : activeProfiles[0]?.id ?? id;
      await this.table.where({ active: 1 }).modify({ active: 0 });
      await this.table.put({
        id,
        name,
        active: activeId === id ? 1 : 0,
      });
      if (activeId !== id) await this.table.update(activeId, { active: 1 });
    });
  }

  public async getUser() {
    return this.table
      .where("id")
      .aboveOrEqual(0)
      .first()
      .then((profile) => (profile ? this.asProfile(profile) : null));
  }

  public async addUser(id: number, name: string) {
    await this.table.add({ name, id, active: 0 });
  }

  public async deleteUser() {
    await this.table.where("id").aboveOrEqual(0).delete();
  }

  public async setActive(id: number) {
    await this.dexie.transaction("rw", this.table, async () => {
      const profile = await this.table.get(id);
      if (!profile) throw new Error("Profile not found");
      await this.table.where({ active: 1 }).modify({ active: 0 });
      await this.table.update(id, { active: 1 });
    });
  }

  public async getActive() {
    return this.table
      .where({ active: 1 })
      .first()
      .then((profile) => (profile ? this.asProfile(profile) : null));
  }

  public asProfile(profile: ProfileModelV1): Profile {
    return ProfilesRepositoryV1.asProfile(profile);
  }

  public static asProfile(profile: ProfileModelV1): Profile {
    return {
      id: profile.id,
      name: profile.name,
      active: Boolean(profile.active),
    };
  }
}
