import { AxiosPage } from "./axios";

import type { Page } from "@playwright/test";

type GotoOptions = Parameters<Page["goto"]>[1];

export class MapPage extends AxiosPage {
  public async goto(url: string, options?: GotoOptions) {
    await this.page.goto(url, options);
  }

  public async gotoTarkovFactoryMap(options?: GotoOptions) {
    await this.page.goto("https://mapgenie.io/tarkov/maps/factory", options);
  }

  public async gotoRedDeadRedemption2Map(options?: GotoOptions) {
    await this.page.goto("https://rdr2map.com/", options);
  }

  public async waitForUser() {
    return this.page.waitForFunction("!!window.user");
  }

  public async waitForReady() {
    await this.waitForAxiosInterceptor();
    await this.waitForUser();
  }

  public async getGameId() {
    return this.page.evaluate(() => window.game!.id);
  }

  public async getMapId() {
    return this.page.evaluate(() => window.mapData?.map.id ?? null);
  }

  public async getUserId() {
    return this.page.evaluate(() => window.user!.id);
  }

  public async getActiveProfile() {
    return this.page.evaluate(() => ({
      id: window.user?.id ?? null,
      name: window.user?.username ?? null,
    }));
  }

  public async getLocationIds() {
    return this.page.evaluate(() =>
      (window.mapData?.locations ?? []).map((location) => location.id)
    );
  }

  public async getCategoryIds() {
    return this.page.evaluate(() =>
      Object.keys(window.mapData?.categories ?? {}).map(Number)
    );
  }

  public async getAlternateMap() {
    return this.page.evaluate(() => {
      const currentMapId = window.mapData?.map.id;
      const alternate = (window.mapData?.maps ?? []).find(
        (map) => map.id !== currentMapId
      );

      if (!alternate) return null;

      return {
        id: alternate.id,
        url: `${window.location.origin}${window.location.pathname}?fmgMapId=${alternate.id}`,
      };
    });
  }

  public async markLocationFound(locationId: number) {
    await this.axios.put(`/api/v1/user/locations/${locationId}`);
  }

  public async unmarkLocationFound(locationId: number) {
    await this.axios.delete(`/api/v1/user/locations/${locationId}`);
  }

  public async trackCategory(categoryId: number) {
    await this.axios.post("/api/v1/user/categories", {
      category: categoryId,
    });
  }

  public async untrackCategory(categoryId: number) {
    await this.axios.delete(`/api/v1/user/categories/${categoryId}`);
  }

  public async addNote(note: Partial<MG.Api.NotePostData> = {}) {
    const mapId = await this.getMapId();
    const locationIds = await this.getLocationIds();
    const locationId = locationIds[0];

    const response = await this.axios.post<MG.Note>("/api/v1/user/notes", {
      map_id: mapId,
      location_id: locationId,
      title: "E2E note",
      description: "Saved from Playwright",
      latitude: 1,
      longitude: 2,
      category: null,
      color: "red",
      ...note,
    });

    return response.data;
  }

  public async updateNote(id: string, updates: Partial<MG.Note>) {
    await this.axios.put(`/api/v1/user/notes/${id}`, updates);
  }

  public async deleteNote(id: string) {
    await this.axios.delete(`/api/v1/user/notes/${id}`);
  }

  public async addPreset(preset: Partial<MG.Api.PresetPostData> = {}) {
    const response = await this.axios.post<MG.Preset>("/api/v1/user/presets", {
      title: "E2E preset",
      icon_id: 1,
      color: "red",
      category_ids: [],
      ordering: [],
      ...preset,
    });

    return response.data;
  }

  public async deletePreset(id: number) {
    await this.axios.delete(`/api/v1/user/presets/${id}`);
  }

  public async reorderPresets(ordering: number[]) {
    await this.axios.post("/api/v1/user/presets/reorder", { ordering });
  }

  public async toggleSetting(label: string) {
    await this.page.getByText(label, { exact: true }).click();
  }

  public async setFoundLocationsShown(shown: boolean) {
    await this.page.evaluate((value) => {
      window.mapManager?.setFoundLocationsShown(value);
      window.$?.("#toggle-found").toggleClass("disabled", !value);
    }, shown);
  }

  public async getFoundLocationsShown() {
    return this.page.evaluate(() => window.mapManager?.showFoundLocations ?? null);
  }

  public async getSettingValue(key: string) {
    return this.page.evaluate((entryKey) => {
      const value = window.localStorage.getItem(entryKey);
      return value === null ? null : JSON.parse(value);
    }, key);
  }

  public async forceUserId(userId: number) {
    // Override user ID to always be 0 for consistent testing
    await this.page.addInitScript((id) => {
      const user = { id };

      Object.defineProperty(window, "user", {
        get: () => user,
        set: (newUser) => {
          Object.assign(user, { ...newUser, id });
        },
        configurable: true,
      });
    }, userId);
  }
}
