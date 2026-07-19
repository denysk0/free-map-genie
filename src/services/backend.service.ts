import { nanoid } from "nanoid";
import { DexieDatabase } from "@/common/storage/databases";
import { Migrator } from "@/common/storage/migrator";
import { createService, type ProxiedObject } from "@/common/messaging";
import { getAuthToken, setAuthToken } from "@/common/auth";
import { normalizeStorageError } from "@/common/storage/databases/dexie/errors";

import { MapgenieService } from "./mapgenie.service";

import { Key, type UserData } from "@/common/storage";
import { validatePresetOrdering } from "@/common/storage/ownership";
import type { Bookmark } from "@/common/bookmark";
import type { BackupOperation } from "@/common/storage/databases/dexie/repositories";

class BackendService {
  private readonly migrator = new Migrator();
  private readonly database = new DexieDatabase();

  private readonly mapgenie = new MapgenieService();

  private async ready() {
    await this.database.open();
  }

  private async getActiveKey(gameId: number) {
    await this.ready();
    const profile = await this.ensureActiveProfile();
    return new Key(gameId, profile.id);
  }

  private async backupActive(
    operation: BackupOperation,
    gameIds?: number[]
  ) {
    const profile = await this.ensureActiveProfile();
    return this.database.createBackup(profile.id, gameIds, operation);
  }

  private async storageOperation<T>(
    operation: string,
    callback: () => Promise<T>
  ) {
    try {
      return await callback();
    } catch (error) {
      throw normalizeStorageError(error, operation);
    }
  }

  public getAuthToken() {
    return getAuthToken();
  }

  public setAuthToken(token: string | null) {
    setAuthToken(token);
  }

  public isLoggedIn() {
    const authToken = this.getAuthToken();
    return !!authToken;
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
    const [estimate, persisted] = await Promise.all([
      this.storageEstimate(),
      this.isStoragePersisted(),
    ]);
    await this.database.selfTest();
    return {
      available: true,
      persisted,
      usage: estimate?.usage ?? null,
      quota: estimate?.quota ?? null,
    };
  }

  public async migrate(domain: string, key: Key) {
    await this.migrator.migrate(domain, key);
  }

  public async updateUser(gameId: number) {
    await this.ready();
    if (!this.isLoggedIn()) {
      return;
    }

    const userData = await this.mapgenie.fetchUser(gameId);

    await this.database.profiles.replaceUser(userData.id, userData.username);
  }

  public async importFromMapgenieAccount(key: Key) {
    await this.ready();
    if (!this.isLoggedIn()) {
      throw new Error("User is not logged in");
    }

    const user = await this.mapgenie.fetchUser(key.gameId);
    await this.database.createBackup(
      key.userId,
      [key.gameId],
      "account-import"
    );
    await this.database.importMapgenie(key, user);
  }

  public async importActiveGameFromMapgenieAccount(gameId: number) {
    return this.importFromMapgenieAccount(await this.getActiveKey(gameId));
  }

  public async migrateActiveGame(domain: string, gameId: number) {
    await this.migrate(domain, await this.getActiveKey(gameId));
  }

  public async import(games: Record<number, UserData>) {
    await this.ready();
    const user = await this.database.profiles.getActive();
    if (user === null) {
      throw new Error("No active user profile found");
    }

    const gameIds = Object.keys(games).map(Number);
    await this.database.createBackup(user.id, gameIds, "file-import");
    return this.database.import(user.id, games);
  }

  public async export(userId: number, gameId?: number) {
    await this.ready();
    const games = await this.database.export(userId, gameId);

    return { userId, games };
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
    const backups = await this.database.listBackups(profile.id);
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

  public async restoreActiveBackup(id: string) {
    const profile = await this.ensureActiveProfile();
    const backup = await this.database.getVerifiedBackup(id);
    if (backup.userId !== profile.id) {
      throw new Error("Backup does not belong to the active profile");
    }
    await this.database.createBackup(
      profile.id,
      backup.gameIds,
      "restore"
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
    return this.getData(await this.getActiveKey(gameId));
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
    note: Omit<MG.Note, "id" | "created_at">
  ) {
    return this.addNote(await this.getActiveKey(gameId), note);
  }

  public async updateActiveNote(
    gameId: number,
    id: string,
    updates: Partial<MG.Note>
  ) {
    const key = await this.getActiveKey(gameId);
    return this.database.notes.updateForKey(key, id, updates);
  }

  public async deleteActiveNote(gameId: number, id: string) {
    const key = await this.getActiveKey(gameId);
    return this.database.notes.deleteForKey(key, id);
  }

  public async addActivePreset(
    gameId: number,
    preset: Omit<MG.Preset, "id" | "order">,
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

  private async addNote(key: Key, note: Omit<MG.Note, "id" | "created_at">) {
    await this.ready();
    const created_at = new Date().toISOString();
    const id = await this.storageOperation("adding a note", () =>
      this.database.notes.add(key, { ...note, created_at })
    );
    const user_id = key.userId;
    return { ...note, user_id, created_at, id };
  }

  private async addPreset(
    key: Key,
    preset: Omit<MG.Preset, "id" | "order">,
    ordering: number[]
  ) {
    await this.ready();
    return this.storageOperation("adding a preset", () =>
      this.database.transaction(
        "rw",
        this.database.presets.table,
        this.database.presetsOrdering.table,
        async () => {
          const order = ordering.length;
          const id = await this.database.presets.add(key, preset);

          await this.reorderPresets(key, [...ordering, id]);

          return { ...preset, order, id };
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
    return this.database.bookmarks.get();
  }

  public async addBookmark(bookmark: Omit<Bookmark, "createdAt">) {
    await this.ready();
    const createdAt = new Date().toISOString();
    await this.database.bookmarks.add({ ...bookmark, createdAt });
  }

  public async deleteBookmark(url: string) {
    await this.ready();
    await this.database.bookmarks.delete(url);
  }

  public async getActiveProfile() {
    await this.ready();
    return this.database.profiles.getActive();
  }

  public async ensureActiveProfile() {
    await this.ready();
    const profiles = await this.database.profiles.get();
    const activeProfiles = profiles.filter((profile) => profile.active);
    if (activeProfiles.length === 1) return activeProfiles[0];

    const profile =
      activeProfiles[0] ??
      profiles[0] ??
      (await this.database.profiles.addGuest());
    await this.database.profiles.setActive(profile.id);
    return { ...profile, active: true };
  }

  public async getProfiles() {
    await this.ready();
    return this.database.profiles.get();
  }

  public async addGuestProfile() {
    await this.ready();
    return this.database.profiles.addGuest();
  }

  public async deleteGuestProfile(id: number) {
    await this.ready();
    const profile = (await this.database.profiles.get()).find(
      (entry) => entry.id === id
    );
    if (!profile || profile.id >= 0) {
      throw new Error("Guest profile not found");
    }
    await this.database.createBackup(id, undefined, "profile-delete");
    await this.database.removeProfileData(id);
    await this.ensureActiveProfile();
    return this.database.profiles.get();
  }

  public async setActiveProfile(id: number) {
    await this.ready();
    const profiles = await this.database.profiles.get();
    if (!profiles.some((profile) => profile.id === id)) {
      throw new Error("Profile not found");
    }
    await this.database.profiles.setActive(id);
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
