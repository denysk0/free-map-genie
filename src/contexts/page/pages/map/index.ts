import { Page, type PageHealth } from "../page";
import { UI } from "./ui";

import { Client } from "@/common/client";
import { mapDataUtils } from "@/common/mapgenie";
import { waitForProperty } from "@/common/object";

import { fixMapLinks } from "@/common/mapgenie";
import { LazyGetter } from "lazy-get-decorator";

export class MapPage extends Page {
  private client = new Client();
  private ui = new UI();
  private requestedMapId: number | null | undefined;
  private setStage(stage: string) {
    document.documentElement.dataset.fmgStage = `map:${stage}`;
  }
  private readonly onLocationMarked = (e: CustomEvent<Client.LocationEvent>) => {
    window.dispatchEvent(
      new CustomEvent<Client.LocationEvent>("locationMarked", {
        detail: e.detail,
      })
    );
  };

  private async withTimeout<T>(
    promise: Promise<T>,
    timeout: number,
    message: string
  ) {
    this.assertActive();
    let handle: number | undefined;
    let abortHandler: (() => void) | undefined;

    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      handle = window.setTimeout(
        () => reject(new Error(`${message} timed out after ${timeout}ms.`)),
        timeout
      );
    });

    const aborted = new Promise<never>((_resolve, reject) => {
      abortHandler = () => reject(this.signal.reason ?? new Error("Aborted"));
      this.signal.addEventListener("abort", abortHandler, { once: true });
    });

    try {
      return await Promise.race([promise, timeoutPromise, aborted]);
    } finally {
      if (handle !== undefined) {
        window.clearTimeout(handle);
      }
      if (abortHandler) this.signal.removeEventListener("abort", abortHandler);
    }
  }

  private async setupUser() {
    this.assertActive();
    const user = window.user;
    if (!user) return;

    user.realId = user.id;
    window.isPro = true;
    user.hasPro = true;

    window.mapData!.maxMarkedLocations = Infinity;

    const activeUserId = await this.client.getActiveUserId();
    if (activeUserId === undefined) {
      throw new Error("Active FMG profile is unavailable");
    }
    user.id = activeUserId;
  }

  private getTrackedCategoryIdsForCurrentMap(categoryIds: number[]) {
    const categories = window.mapData?.categories ?? {};
    const availableCategoryIds = new Set(
      Object.keys(categories).map((id) => Number(id))
    );

    const filteredCategoryIds = categoryIds.filter((id) =>
      availableCategoryIds.has(id)
    );

    if (filteredCategoryIds.length !== categoryIds.length) {
      const ignoredCategoryIds = categoryIds.filter(
        (id) => !availableCategoryIds.has(id)
      );
      logger.warn(
        "Ignoring tracked categories that are not available on the current map.",
        ignoredCategoryIds
      );
    }

    return filteredCategoryIds;
  }

  private filterTrackedCategoriesForCurrentMap() {
    if (!window.user) return;

    window.user.trackedCategoryIds = this.getTrackedCategoryIdsForCurrentMap(
      window.user.trackedCategoryIds ?? []
    );
  }

  private async loadUserData() {
    // Legacy import must never block or fail page startup.
    try {
      await this.client.migrate();
    } catch (error) {
      logger.warn("Legacy data import was skipped.", error);
    }
    const data = await this.client.getData();

    const pageLocations = window.mapData!.locations ?? [];
    const locationsById = Object.fromEntries(
      pageLocations.map((loc) => [loc.id, loc])
    );

    const filteredLocations =
      pageLocations.length > 0
        ? Object.fromEntries(
            Object.keys(data.locations)
              .filter((id) => !!locationsById[id])
              .map((id) => [id, true])
          )
        : data.locations;

    const filteredNotes = data.notes.filter(
      (note) => note.map_id === window.mapData!.map.id
    );

    window.user!.locations = filteredLocations;
    window.user!.trackedCategoryIds = this.getTrackedCategoryIdsForCurrentMap(
      data.trackedCategoryIds
    );

    window.mapData!.notes = filteredNotes;
    window.mapData!.presets = data.presets;

    logger.log(
      `Loaded ${Object.keys(filteredLocations).length} saved FMG locations.`
    );
  }

  private getSavedLocationIdsForCurrentMap() {
    const savedLocationIds = Object.keys(window.user?.locations ?? {})
      .filter((id) => window.user!.locations[id])
      .map(Number);

    const stateLocationIds = Object.keys(
      window.store?.getState().map.locationById ?? {}
    ).map(Number);

    const currentMapLocationIds =
      stateLocationIds.length > 0
        ? stateLocationIds
        : (window.mapData?.locations ?? []).map((loc) => loc.id);

    if (currentMapLocationIds.length === 0) return [];

    const currentMapLocationIdsSet = new Set(currentMapLocationIds);
    return savedLocationIds.filter((id) => currentMapLocationIdsSet.has(id));
  }

  private async waitForMapObject(timeout = 5000) {
    await waitForProperty(window, "mapManager", 10000, this.signal);

    const deadline = Date.now() + timeout;
    while (!window.mapManager?.map && Date.now() < deadline) {
      this.assertActive();
      await new Promise((resolve) => window.setTimeout(resolve, 100));
    }

    return window.mapManager?.map ?? null;
  }

  private async waitForMapStyle(timeout = 5000) {
    const map = await this.waitForMapObject(timeout);
    if (!map) return;

    if (typeof map.loaded === "function" && map.loaded()) {
      return;
    }

    if (typeof map.on !== "function") {
      return;
    }

    await this.withTimeout(
      new Promise<void>((resolve) => {
        map.on("load", () => resolve());
        map.on("idle", () => resolve());
      }),
      timeout,
      "Waiting for MapGenie map style"
    ).catch((err) => {
      logger.warn("Map style event did not arrive before timeout.", err);
    });
  }

  private async updateFoundLocationsStyle() {
    try {
      window.mapManager?.updateFoundLocationsStyle();
      return;
    } catch (err) {
      logger.warn(
        "Could not update found location style immediately; retrying after map load.",
        err
      );
    }

    try {
      await this.waitForMapStyle();
      window.mapManager?.updateFoundLocationsStyle();
    } catch (err) {
      logger.warn("Could not update found location style after retry.", err);
    }
  }

  private async syncSavedLocationsToMap() {
    const store = window.store;
    if (!store) return;

    const locationIds = this.getSavedLocationIdsForCurrentMap();
    if (locationIds.length === 0) return;

    const state = store.getState();
    const foundLocations = state.user.foundLocations ?? {};
    const missingLocationIds = locationIds.filter(
      (id) => !foundLocations[id]
    );

    if (missingLocationIds.length > 0) {
      store.dispatch({
        type: "MG:USER:MARK_LOCATIONS",
        meta: {
          locationIds: missingLocationIds,
          found: true,
        },
      } as any);
    }

    await this.updateFoundLocationsStyle();

    logger.log(
      `Synced ${locationIds.length} saved FMG locations to the map` +
        ` (${missingLocationIds.length} newly marked).`
    );
  }

  private lockValue(obj: object, key: PropertyKey, value: unknown) {
    Object.defineProperty(obj, key, {
      configurable: true,
      enumerable: true,
      get: () => value,
      set: () => {},
    });
  }

  private lockProData() {
    if (window.user) {
      this.lockValue(window, "isPro", true);
      this.lockValue(window.user, "hasPro", true);
      this.lockValue(window.user, "locations", window.user.locations);
      this.lockValue(
        window.user,
        "trackedCategoryIds",
        window.user.trackedCategoryIds
      );
    }

    if (window.mapData) {
      this.lockValue(window.mapData, "maxMarkedLocations", Infinity);
      this.lockValue(window.mapData, "notes", window.mapData.notes);
      this.lockValue(window.mapData, "presets", window.mapData.presets);
    }
  }

  private async unlockMapLinks() {
    try {
      await this.withTimeout(
        fixMapLinks(this.client.mapgenie),
        5000,
        "MapGenie map link catalog"
      );
    } catch (err) {
      logger.error("Failed to unlock map links, loading map anyway.", err);
    }
  }

  @LazyGetter()
  private get fmgMapId() {
    const urlParams = new URLSearchParams(window.location.search);
    const rawMapId = urlParams.get("fmgMapId");
    if (rawMapId === null) {
      this.requestedMapId = null;
      return null;
    }

    const mapId = Number(rawMapId);
    if (!Number.isSafeInteger(mapId) || mapId <= 0) {
      throw new Error("Requested map is invalid");
    }

    this.requestedMapId = mapId;
    return mapId;
  }

  private requireCurrentMap() {
    const rawGameId = window.game?.id;
    if (typeof rawGameId !== "number" || !Number.isSafeInteger(rawGameId)) {
      throw new Error("Current game is unavailable");
    }
    const gameId: number = rawGameId;
    if (gameId <= 0) {
      throw new Error("Current game is unavailable");
    }

    const map = window.mapData?.map;
    const rawMapId = map?.id;
    if (typeof rawMapId !== "number" || !Number.isSafeInteger(rawMapId)) {
      throw new Error("Current map is unavailable");
    }
    const mapId: number = rawMapId;
    if (mapId <= 0) {
      throw new Error("Current map is unavailable");
    }
    if (!map) {
      throw new Error("Current map is unavailable");
    }

    const maps = window.mapData?.maps ?? [];
    if (maps.length > 0 && !maps.some((entry) => entry.id === mapId)) {
      throw new Error("Current map is not valid for this game");
    }

    const invalidLocation = (window.mapData?.locations ?? []).find(
      (location) =>
        !Number.isSafeInteger(location.id) || location.id <= 0
    );
    if (invalidLocation) {
      throw new Error("Current map contains invalid locations");
    }

    return map;
  }

  private async loadMapDataForMapId(mapId: number) {
    const map = await this.client.mapgenie.fetchMap(mapId);
    mapDataUtils.loadMapData(map, {
      preserveMapConfig: mapId === window.mapData?.map.id,
      swapTileCoordinates: mapDataUtils.getStoredTileCoordinateSwap(
        map.game_id,
        map.id
      ),
    });
  }

  private async loadMapData() {
    if (!window.mapData) return;

    if (this.fmgMapId !== null) {
      await this.loadMapDataForMapId(this.fmgMapId);
    }
  }

  private async loadHeatmaps() {
    if (!window.mapData?.heatmapGroups) return;
    if (this.fmgMapId === null) return;

    const hasHeatmaps = window.mapData.heatmapGroups.length > 0;
    if (!hasHeatmaps) return;

    const heatmaps = await this.client.mapgenie.fetchHeatmaps(
      window.mapData!.map.id
    );

    mapDataUtils.loadHeatmaps(heatmaps);
  }

  private async loadRemoteMapData() {
    try {
      await this.loadMapData();
      await this.loadHeatmaps();
    } catch (err) {
      logger.error("Failed to load pro map data, loading map anyway.", err);
      this.requestedMapId = null;
    }
  }

  private setupEventListeners() {
    this.client.on("locationMarked", this.onLocationMarked);
  }

  private fixAltMapSdk() {
    if (window.config?.altMapSdk) {
      window.google = window.google || {};
      window.google.maps = window.google.maps || {
        Size: function () {},
      };
    }
  }

  private syncMapUrl() {
    const params = new URLSearchParams(window.location.search);
    const currentMap = this.requireCurrentMap();
    if (
      this.requestedMapId !== null &&
      this.requestedMapId !== undefined &&
      currentMap.id === this.requestedMapId
    ) {
      params.set("fmgMapId", String(this.requestedMapId));
    } else {
      params.delete("fmgMapId");
    }

    const search = params.toString();
    const url = search
      ? `${window.location.pathname}?${search}`
      : window.location.pathname;

    window.history.replaceState({}, document.title, url);
  }

  private async login() {
    await waitForProperty(window, "mapManager", 10000, this.signal);

    const $loginLink = $(`#user-panel a[href$="/login"]`);
    if ($loginLink.length > 0) {
      const href = $loginLink[0].getAttribute("href");
      if (href) {
        window.location.href = href;
      }
    } else {
      logger.warn("Login link not found.");
    }
  }

  private async activateMapScript() {
    if (window.mapManager) return;

    try {
      await waitForProperty(window, "mapManager", 30000, this.signal);
    } catch (err) {
      logger.warn("MapGenie map script did not initialize in time.", err);
    }
  }

  private async installRequestInterceptor() {
    try {
      await this.withTimeout(
        this.client.installInterceptor(this.signal),
        10000,
        "FMG request interceptor installation"
      );
    } catch (err) {
      logger.error("Failed to install FMG request interceptor.", err);
    }
  }

  private refreshPageState() {
    const store = window.store;
    if (store) {
      const state = store.getState();
      const foundCount = Object.values(state.user.foundLocations ?? {}).filter(
        Boolean
      ).length;

      store.dispatch({
        type: "MG:USER:UPDATE_FOUND_LOCATIONS_COUNT",
        meta: { count: foundCount },
      } as any);
      store.dispatch({
        type: "MG:USER:UPDATE_CATEGORY_PROGRESS",
        meta: undefined,
      } as any);
    }

    window.mapManager?.popup?._update?.();
    window.mapManager?.autoPanPopup?.();
    window.mapManager?.map?.resize?.();
  }

  public health(): PageHealth {
    return {
      clientKey: this.client.isLoggedIn ? "healthy" : "unavailable",
      interceptor: this.client.hasInterceptor ? "healthy" : "initializing",
    };
  }

  public async start() {
    this.assertActive();
    this.setStage("page-data");
    await waitForProperty(window, "game", 10000, this.signal);
    await waitForProperty(window, "mapData", 10000, this.signal);
    this.setStage("storage");
    await this.client.openStorage();
    this.assertActive();
    this.requireCurrentMap();

    this.setStage("profile");
    await this.setupUser();

    this.setStage("remote-data");
    await this.loadRemoteMapData();
    this.assertActive();
    this.requireCurrentMap();

    // MapGenie stores tracked categories per game. Only pass categories that
    // exist on this map or its map script may fail during initialization.
    this.filterTrackedCategoriesForCurrentMap();

    if (window.config) {
      window.config.proOnlyMedia = false;
      window.config.checklistEnabled = true;
      window.config.presetsEnabled = true;
      window.config.iconSizeToggleEnabled = true;
    }

    this.setStage("map-links");
    await this.unlockMapLinks();
    this.assertActive();

    if (!window.user) {
      await this.activateMapScript();

      if (import.meta.env.DEV) {
        await this.login();
      }

      return;
    }

    let persistenceReady = false;
    this.setStage("user-data");
    try {
      try {
        await this.client.storageRequestPersist();
      } catch (err) {
        logger.debug("Persistent storage request failed.", err);
      }
      this.client.loginFromMap();
      await this.loadUserData();
      this.assertActive();
      persistenceReady = true;
    } catch (err) {
      logger.error("Failed to load FMG user data, loading map anyway.", err);
    }

    this.fixAltMapSdk();

    this.lockProData();

    this.setStage("map-script");
    await this.activateMapScript();
    if (persistenceReady) {
      this.setStage("interceptor");
      await this.installRequestInterceptor();
      this.setStage("location-sync");
      await this.syncSavedLocationsToMap();
      this.refreshPageState();
    }

    this.setupEventListeners();
    this.setStage("ui");
    await this.ui.mount();

    this.syncMapUrl();
  }

  public stop() {
    super.stop();
    this.client.off("locationMarked", this.onLocationMarked);
    this.client.uninstallInterceptor();
    this.ui.unmount();
  }

  public async reconnect() {
    this.assertActive();
    if (this.client.isLoggedIn) await this.installRequestInterceptor();
  }

  public async info() {
    const userId = window.user?.id ?? "not logged in";
    const game = window.game?.title ?? null;
    const gameId = window.game?.id ?? null;
    const map = window.mapData?.map.title ?? null;
    const mapId = window.mapData?.map.id ?? null;

    return {
      userId,
      game,
      gameId,
      map,
      mapId,
    };
  }
}
