import { Page } from "../page";

import { Client } from "@/common/client";
import { waitForProperty } from "@/common/object";
import { waitForElement } from "@/common/dom";

import { GuideState } from "./state";

export class GuidePage extends Page {
  private readonly isTarkovQuest17Page =
    window.location.pathname === "/tarkov/guides/quests-17";

  private readonly state = new GuideState();

  private readonly client = new Client();
  private mapWindow?: Window;
  private mapElement?: HTMLIFrameElement;
  private readonly onLocationMarked = (
    e: CustomEvent<Client.LocationEvent>
  ) => {
    const { locationId, found } = e.detail;
    this.state.markLocationFound(locationId, found);
  };
  private readonly onMapLoad = () => {
    void this.attachMapListener().catch((error) => {
      if (!this.signal.aborted) logger.warn("Could not reconnect guide map.", error);
    });
  };

  private async loadUserData() {
    if (!window.user) {
      throw new Error("User or mapData is not available");
    }

    await this.client.migrate();
    const data = await this.client.getData();

    window.foundLocations = data.locations;
    window.user.locations = data.locations;

    const state = await this.state.waitForState();
    this.state.resetState();

    // Update state found locations
    state.foundLocations = data.locations;
  }

  private validateMapData(mapWindow: Window | null | undefined) {
    const mapId = mapWindow?.mapData?.map.id ?? null;
    if (mapId !== null && (!Number.isSafeInteger(mapId) || mapId <= 0)) {
      throw new Error("Guide map is unavailable");
    }

    const locationIds = (mapWindow?.mapData?.locations ?? []).map(
      (location) => location.id
    );
    if (
      !locationIds.every(
        (locationId) => Number.isSafeInteger(locationId) && locationId > 0
      )
    ) {
      throw new Error("Guide map contains invalid locations");
    }
  }

  private async getMapElement() {
    return waitForElement<HTMLIFrameElement>(document, "#sticky-map iframe", {
      signal: this.signal,
    });
  }

  private async getMapWindow() {
    const mapElement = await this.getMapElement();
    const mapWindow = await waitForProperty(
      mapElement,
      "contentWindow",
      10000,
      this.signal
    );
    await waitForProperty(mapWindow!, "mapData", 10000, this.signal);
    return mapWindow;
  }

  private async setupUser(userId?: number) {
    if (userId === undefined) return;

    // Get the active user from the backend
    const activeUserId = await this.client.getActiveUserId();

    // Client requires a user to object to function properly
    // So we create a dummy user
    window.user = {
      id: activeUserId ?? userId,
      realId: userId,
      hasPro: false,
      locations: {},
      trackedCategoryIds: [],
      role: "user",
      suggestions: [],
    };

    // Mark user as pro to unlock all features in the guide
    window.isPro = true;
    window.user!.hasPro = true;
  }

  private async getUserId() {
    if (this.isTarkovQuest17Page) {
      await waitForProperty(window, "config", 10000, this.signal);
      return window.user?.id;
    }

    const mapWindow = await this.getMapWindow();
    return mapWindow?.user?.id;
  }

  private fixCheckbox(checkbox: HTMLInputElement) {
    const $this = $(checkbox);

    const locationId = $this.data("location-id");

    if (!locationId) {
      logger.warn("Checkbox has no data-location-id attribute");
      return;
    }

    const isFound = window.foundLocations![locationId] ?? false;

    // Update the checkbox state
    $this.prop("checked", isFound);

    // Update the checklist item row state if applicable
    const $td = $this.parent();
    const $tr = $td?.parent();

    if ($tr && $tr.is(".checklist-item")) {
      $tr.toggleClass("found", isFound);
    }
  }

  private fixState(checkbox: HTMLInputElement) {
    const $this = $(checkbox);
    const locationId = $this.data("location-id");

    if (!locationId) {
      logger.warn("Checkbox has no data-location-id attribute");
      return;
    }

    this.state.fixStateForLocationId(checkbox, locationId);
  }

  private fixCheckboxes() {
    // Make sure the guide script checkboxes are unchecked
    $<HTMLInputElement>(".check").each((_, checkbox) => {
      this.fixCheckbox(checkbox);
      this.fixState(checkbox);
    });

    this.state.updateCounts();
  }

  private async attachMapListener() {
    const mapWindow = await this.getMapWindow();
    this.mapWindow?.removeEventListener(
      "locationMarked",
      this.onLocationMarked as EventListener
    );
    this.mapWindow = mapWindow ?? undefined;
    mapWindow?.addEventListener(
      "locationMarked",
      this.onLocationMarked as EventListener
    );
  }

  private async setupEventListeners() {
    if (this.isTarkovQuest17Page) {
      return;
    }

    await this.attachMapListener();

    this.mapElement = await this.getMapElement();
    this.mapElement.addEventListener("load", this.onMapLoad);
  }

  public async start() {
    this.assertActive();
    const userId = await this.getUserId();
    this.assertActive();

    await this.setupUser(userId);
    this.assertActive();

    if (userId === undefined) {
      return;
    }

    await this.client.openStorage();
    this.assertActive();

    try {
      await this.client.storageRequestPersist();
    } catch (error) {
      logger.debug("Persistent storage request failed.", error);
    }
    this.assertActive();

    // Login client from guide data
    await this.client.loginFromGuide(this.signal);

    if (!this.isTarkovQuest17Page) {
      this.validateMapData(await this.getMapWindow());
    }

    // Load user data
    await this.loadUserData();

    this.fixCheckboxes();

    await this.setupEventListeners();
    await this.client.installInterceptor(this.signal);
  }

  public async info(): Promise<Record<string, any>> {
    const userId = await this.getUserId();

    if (this.isTarkovQuest17Page) {
      return {
        userId: userId ?? "not logged in",
        game: "Tarkov",
        gameId: this.client.gameId,
      };
    }

    const mapWindow = await this.getMapWindow();
    this.validateMapData(mapWindow);
    const gameId = mapWindow?.game?.id ?? null;
    const game = mapWindow?.game?.title ?? null;

    return {
      userId: userId ?? "not logged in",
      game,
      gameId: gameId,
    };
  }

  public async dataScope(): Promise<{
    mapId: number | null;
    locationIds: number[];
  }> {
    if (this.isTarkovQuest17Page) return super.dataScope();
    const mapWindow = await this.getMapWindow();
    this.validateMapData(mapWindow);
    return {
      mapId: mapWindow?.mapData?.map.id ?? null,
      locationIds: (mapWindow?.mapData?.locations ?? []).map(
        (location) => location.id
      ),
    };
  }

  public stop() {
    super.stop();
    this.client.uninstallInterceptor();
    this.mapWindow?.removeEventListener(
      "locationMarked",
      this.onLocationMarked as EventListener
    );
    this.mapElement?.removeEventListener("load", this.onMapLoad);
    this.mapWindow = undefined;
    this.mapElement = undefined;
  }

  public async reconnect() {
    this.assertActive();
    if (this.client.isLoggedIn) {
      await this.client.installInterceptor(this.signal);
    }
  }
}
