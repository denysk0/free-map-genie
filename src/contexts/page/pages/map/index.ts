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
  private readonly timers = new Set<number>();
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
    await this.client.migrate();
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
      await fixMapLinks(this.client.mapgenie);
    } catch (err) {
      logger.error("Failed to unlock map links, loading map anyway.", err);
    }
  }

  @LazyGetter()
  private get fmgMapId() {
    const urlParams = new URLSearchParams(window.location.search);
    const mapIdParmam = urlParams.get("fmgMapId") ?? undefined;
    return mapIdParmam ? Number(mapIdParmam) : null;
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
      // If MapGenie's data API blocks a request, still boot the page's own map.
      await this.loadMapData();
      await this.loadHeatmaps();
    } catch (err) {
      logger.error("Failed to load pro map data, loading map anyway.", err);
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

  private restoreFmgMapId() {
    if (this.fmgMapId !== null) {
      const params = new URLSearchParams();
      params.set("fmgMapId", this.fmgMapId.toString());

      window.history.replaceState(
        {},
        document.title,
        `${window.location.pathname}?${params}`
      );
    }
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

  public health(): PageHealth {
    return {
      clientKey: this.client.isLoggedIn ? "healthy" : "unavailable",
      interceptor: this.client.hasInterceptor ? "healthy" : "initializing",
    };
  }

  public async start() {
    this.assertActive();
    await waitForProperty(window, "mapData", 10000, this.signal);

    await this.setupUser();

    // Load map data and heatmaps for pro maps and maps with heatmaps
    await this.loadRemoteMapData();
    this.assertActive();

    // MapGenie stores tracked categories per game. Only pass categories that
    // exist on this map or its map script may fail during initialization.
    this.filterTrackedCategoriesForCurrentMap();

    // Overwrite some game config options
    if (window.config) {
      window.config.proOnlyMedia = false;
      window.config.checklistEnabled = true;
      window.config.presetsEnabled = true;
      window.config.iconSizeToggleEnabled = true;
    }

    // Unlock pro map links
    await this.unlockMapLinks();
    this.assertActive();

    if (!window.user) {
      await this.activateMapScript();

      // In development mode, auto-login and load map data to speed up testing
      if (import.meta.env.DEV) {
        await this.login();
      }

      return;
    }

    let persistenceReady = false;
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

    // Fix alt map sdk if needed
    this.fixAltMapSdk();

    this.lockProData();

    await this.activateMapScript();
    if (persistenceReady) {
      await this.installRequestInterceptor();
      await this.syncSavedLocationsToMap();
    }

    this.setupEventListeners();
    await this.ui.mount();

    // Restore fmgMapId param on pro maps
    this.restoreFmgMapId();

    this.forceProUiRefresh();
  }

  private forceProUiRefresh() {
    const fire = () => {
      try {
        document.dispatchEvent(new Event("visibilitychange"));
        window.dispatchEvent(new Event("focus"));
        window.dispatchEvent(new Event("resize"));
      } catch {}
    };
    fire();
    [600, 1800].forEach((delay) => {
      const timer = window.setTimeout(() => {
        this.timers.delete(timer);
        if (!this.signal.aborted) fire();
      }, delay);
      this.timers.add(timer);
    });
  }

  public stop() {
    super.stop();
    this.client.off("locationMarked", this.onLocationMarked);
    this.client.uninstallInterceptor();
    this.timers.forEach((timer) => window.clearTimeout(timer));
    this.timers.clear();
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
