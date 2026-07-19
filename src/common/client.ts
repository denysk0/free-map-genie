import { AxiosInterceptor } from "@/common/axios";
import { waitForProperty } from "@/common/object";

import backendService from "@/services/backend.service";
import legacyMigrationService from "@/services/legacyMigration.service";
import mapgenieService from "@/services/mapgenie.service";

export class Client {
  private readonly et: EventTarget = new EventTarget();

  private readonly backend = backendService.use();
  private readonly legacyMigration = legacyMigrationService.use();
  public readonly mapgenie = mapgenieService.use();

  private interceptor?: AxiosInterceptor;
  private _gameId?: number;

  public get isLoggedIn(): boolean {
    return this._gameId !== undefined;
  }

  public get gameId(): number {
    if (this._gameId === undefined) {
      throw new Error("Client is not logged in");
    }
    return this._gameId;
  }

  public get hasInterceptor(): boolean {
    return this.interceptor !== undefined;
  }

  public loginFromMap() {
    const gameId = window.game?.id;
    if (!gameId) throw new Error("Current game is unavailable");
    this.loginFromGame(gameId);
  }

  public loginFromGame(gameId: number) {
    if (!Number.isSafeInteger(gameId) || gameId <= 0) {
      throw new Error("Invalid game ID");
    }
    this._gameId = gameId;
  }

  public async loginFromGuide(signal?: AbortSignal) {
    try {
      const axios = await waitForProperty(window, "axios", 10000, signal);
      const gameId = axios!.defaults.headers.common["X-Game-ID"];

      if (gameId) {
        this.loginFromGame(Number(gameId));
        return;
      }
    } catch (err) {
      logger.debug("Could not read the game ID from Axios headers.", err);
    }
    const gameId = window.game?.id;
    if (!gameId) throw new Error("Current game is unavailable");
    this.loginFromGame(gameId);
  }

  public async installInterceptor(signal?: AbortSignal) {
    if (this.interceptor) return;
    const axios = await waitForProperty(window, "axios", 10000, signal);
    this.interceptor = new AxiosInterceptor(axios!);
    this.registerHandlers();
    document.documentElement.dataset.fmgInterceptor = "ready";
  }

  public uninstallInterceptor() {
    this.interceptor?.uninstall();
    this.interceptor = undefined;
    delete document.documentElement.dataset.fmgInterceptor;
  }

  public async getData() {
    const {
      locations,
      trackedCategoryIds,
      notes,
      presets: userPresets,
      presetOrdering,
    } = await this.backend.getActiveGameData(this.gameId);

    const demoPresets = await this.getDemoPresets();
    const presets = [...demoPresets, ...userPresets]
      .map((preset) => {
        const newPreset = { ...preset, order: 0 };
        const order = presetOrdering.indexOf(preset.id);
        newPreset.order = order !== -1 ? order : 0;
        return newPreset;
      })
      .sort((a, b) => a.order - b.order);

    return {
      locations,
      trackedCategoryIds,
      notes,
      presets,
    };
  }

  public async storageRequestPersist() {
    const isPersistend = await this.backend.isStoragePersisted();
    if (isPersistend) return true;
    return this.backend.storageRequestPersist();
  }

  public async openStorage() {
    await this.backend.openStorage();
  }

  public async migrate() {
    const domain = window.location.host;
    const legacyUserId =
      typeof window.user?.realId === "number" && window.user.realId >= 0
        ? window.user.realId
        : typeof window.user?.id === "number" && window.user.id >= 0
          ? window.user.id
          : 0;
    const snapshot = await this.legacyMigration.readActiveGame(
      domain,
      this.gameId,
      legacyUserId
    );
    return this.backend.migrateActiveGame(domain, this.gameId, snapshot);
  }

  private async getDemoPresets() {
    let presets = window.mapData?.presets;

    // Fallback to fetching from API if not available in mapData
    if (!presets) {
      try {
        const game = await this.mapgenie.fetchGame(this.gameId);
        presets = game.default_presets;
      } catch (error) {
        logger.debug("Could not fetch default presets.", error);
        presets = [];
      }
    }

    //Invert IDs to avoid conflicts with local saved presets
    return presets.map((preset) => ({
      ...preset,
      id: -Math.abs(preset.id),
    }));
  }

  public async getActiveUserId() {
    const user = await this.backend.getActiveProfile();
    return user?.id;
  }

  public on<K extends keyof Client.EventMap>(
    event: K,
    listener: (e: CustomEvent<Client.EventMap[K]>) => void
  ) {
    this.et.addEventListener(event, listener as EventListener);
  }

  public off<K extends keyof Client.EventMap>(
    event: K,
    listener: (e: CustomEvent<Client.EventMap[K]>) => void
  ) {
    this.et.removeEventListener(event, listener as EventListener);
  }

  private registerHandlers() {
    if (!this.interceptor) return;
    if (!this.isLoggedIn) return;

    this.interceptor.put<{ id: string }>(
      "/api/v1/user/locations/:id",
      async (ctx) => {
        logger.debug("Intercepted location mark request", ctx);
        await this.backend.markActiveLocationFound(
          this.gameId,
          Number(ctx.params.id),
          true
        );
        this.et.dispatchEvent(
          new CustomEvent<Client.LocationEvent>("locationMarked", {
            detail: {
              locationId: Number(ctx.params.id),
              found: true,
            },
          })
        );
        ctx.block();
      }
    );

    this.interceptor.delete<{ id: string }>(
      "/api/v1/user/locations/:id",
      async (ctx) => {
        logger.debug("Intercepted location unmark request", ctx);
        await this.backend.markActiveLocationFound(
          this.gameId,
          Number(ctx.params.id),
          false
        );
        this.et.dispatchEvent(
          new CustomEvent<Client.LocationEvent>("locationMarked", {
            detail: {
              locationId: Number(ctx.params.id),
              found: false,
            },
          })
        );
        ctx.block();
      }
    );

    this.interceptor.post<{}, { category: number }>(
      "/api/v1/user/categories",
      async (ctx) => {
        logger.debug("Intercepted category track request", ctx);
        await this.backend.trackActiveCategory(
          this.gameId,
          ctx.postData.category,
          true
        );
        ctx.block();
      }
    );

    this.interceptor.delete<{ id: string }>(
      "/api/v1/user/categories/:id",
      async (ctx) => {
        logger.debug("Intercepted category untrack request", ctx);
        await this.backend.trackActiveCategory(
          this.gameId,
          Number(ctx.params.id),
          false
        );
        ctx.block();
      }
    );

    this.interceptor.post<{}, MG.Api.NotePostData>(
      "/api/v1/user/notes",
      async (ctx) => {
        logger.debug("Intercepted note create request", ctx);
        const {
          map_id,
          title,
          description,
          color,
          category,
          latitude,
          longitude,
          user_id,
        } = ctx.postData;
        const note = await this.backend.addActiveNote(
          this.gameId,
          JSON.stringify({
            map_id,
            title,
            description,
            color,
            category,
            latitude,
            longitude,
            user_id:
              typeof user_id === "number" && Number.isSafeInteger(user_id)
                ? user_id
                : (window.user?.id ?? 0),
          })
        );
        ctx.block(note);
      }
    );

    this.interceptor.put<{ id: string }, Partial<MG.Note>>(
      "/api/v1/user/notes/:id",
      async (ctx) => {
        logger.debug("Intercepted note update request", ctx);
        await this.backend.updateActiveNote(
          this.gameId,
          ctx.params.id,
          JSON.stringify(ctx.postData)
        );
        ctx.block();
      }
    );

    this.interceptor.delete<{ id: string }>(
      "/api/v1/user/notes/:id",
      async (ctx) => {
        logger.debug("Intercepted note delete request", ctx);
        await this.backend.deleteActiveNote(this.gameId, ctx.params.id);
        ctx.block();
      }
    );

    this.interceptor.post<{}, MG.Api.PresetPostData>(
      "/api/v1/user/presets",
      async (ctx) => {
        logger.debug("Intercepted preset create request", ctx);
        const data = ctx.postData as MG.Api.PresetPostData & {
          category_ids?: number[];
        };
        const { ordering } = data;
        const presetData = {
          title: data.title,
          categories: data.categories ?? data.category_ids ?? [],
        };
        const preset = await this.backend.addActivePreset(
          this.gameId,
          JSON.stringify(presetData),
          ordering
        );
        ctx.block(preset);
      }
    );

    this.interceptor.delete<{ id: string }>(
      "/api/v1/user/presets/:id",
      async (ctx) => {
        logger.debug("Intercepted preset delete request", ctx);
        await this.backend.deleteActivePreset(
          this.gameId,
          Number(ctx.params.id)
        );
        ctx.block();
      }
    );

    this.interceptor.post<{}, { ordering: number[] }>(
      "/api/v1/user/presets/reorder",
      async (ctx) => {
        logger.debug("Intercepted preset reorder request", ctx);
        await this.backend.reorderActivePresets(
          this.gameId,
          ctx.postData.ordering
        );
        ctx.block();
      }
    );
  }
}

export namespace Client {
  export interface LocationEvent {
    locationId: number;
    found: boolean;
  }

  export interface EventMap {
    locationMarked: LocationEvent;
  }
}
