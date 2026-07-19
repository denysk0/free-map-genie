import { createService, type ProxyInstance } from "@/common/messaging";
import { getPageType } from "@/common/mapgenie";
import { createEmptyHealthSnapshot } from "@/common/diagnostics";

import type { Bookmark, ImageUrl } from "@/common/bookmark";
import type { Page } from "@/contexts/page/pages/page";

type PartialBookmark = {
  title: string | null;
  url: string | null;
  preview: ImageUrl | null;
  icon?: ImageUrl | null;
};

const validateBookmark: (
  bookmark: PartialBookmark
) => asserts bookmark is Omit<Bookmark, "pageType" | "createdAt"> = (
  bookmark
) => {
  const missing = (["title", "url", "preview"] as const).filter(
    (name) => !bookmark[name]
  );

  if (missing.length > 0) {
    const missingNames = missing.join(", ");
    logger.error(
      "Missing required meta tags for bookmark creation, missing: " +
        missingNames,
      window.location.href
    );

    throw new Error(
      "Missing required meta tags for bookmark creation, missing: " +
        missingNames
    );
  }
};

const getPageInfoFromHead = (): PartialBookmark => {
  const urlMeta = document.head.querySelector<HTMLMetaElement>(
    "meta[property='og:url']"
  );

  const iconLink = document.head.querySelector<HTMLLinkElement>(
    "link[rel='apple-touch-icon']"
  );

  const titleMeta = document.head.querySelector<HTMLMetaElement>(
    "meta[property='og:title']"
  );

  const imageMeta = document.head.querySelector<HTMLMetaElement>(
    "meta[property='og:image']"
  );
  const canonical = document.head.querySelector<HTMLLinkElement>(
    "link[rel='canonical']"
  );

  return {
    url: urlMeta?.content || canonical?.href || window.location.href,
    title: titleMeta?.content || document.title || null,
    preview: imageMeta?.content || null,
    icon: iconLink?.href || null,
  };
};

const getPreviewForMap = (preview: ImageUrl | null): ImageUrl | null => {
  const mapData = window.mapData;
  const game = window.game;
  if (!mapData || !game) return preview;

  const map = mapData.map;
  const url = `https://cdn.mapgenie.io/images/games/${game.slug}/maps/${map.slug}.jpg`;

  const fallback = typeof preview === "string" ? preview : preview?.fallback;

  return fallback ? { url, fallback } : url;
};

export interface PageState {
  failed: boolean;
  ready: boolean;
  page: Page;
}

export interface PageDataScope {
  gameId: number;
  mapId: number | null;
  locationIds: number[];
}

export class PageService {
  constructor(private readonly state: PageState) {}

  public async createBookmark(): Promise<string> {
    if (this.state.failed) {
      throw new Error("Page script failed to initialize");
    }

    let { url, title, preview, icon } = getPageInfoFromHead();

    const params = new URLSearchParams(window.location.search);
    const fmgMapId = params.get("fmgMapId");

    const mapData = window.mapData;
    const mapId = fmgMapId ?? mapData?.map.id;

    if (mapId) {
      if (!mapData || !window.game) {
        throw new Error("Current map metadata is unavailable");
      }

      const map = mapData.map;
      if (String(mapId) !== String(map.id)) {
        throw new Error("Map ID mismatch");
      }

      const game = window.game;

      preview = getPreviewForMap(preview);

      if (game.title !== map.title) {
        title = game.title + " | " + map.title;
      } else {
        title = game.title;
      }
    }

    const bookmark = { url, preview, title, icon };
    validateBookmark(bookmark);

    if (fmgMapId) {
      const bookmarkUrl = new URL(bookmark.url, window.location.href);
      bookmarkUrl.searchParams.set("fmgMapId", fmgMapId);
      bookmark.url = bookmarkUrl.href;
    }

    const pageType = await getPageType();

    return JSON.stringify({
      ...bookmark,
      pageType: pageType,
      createdAt: String(Date.now()),
    } satisfies Bookmark);
  }

  public async getInfo(): Promise<Record<string, any>> {
    if (this.state.failed) {
      return {
        state: "crashed",
      };
    }

    if (!this.state.ready) {
      return {
        pageType: await getPageType(),
        state: "initializing",
      };
    }

    const info = await this.state.page.info();
    return {
      pageType: await getPageType(),
      state: "running",
      ...info,
    };
  }

  public async getHealthSnapshot() {
    const snapshot = createEmptyHealthSnapshot();

    if (this.state.failed) {
      snapshot.components.pageBridge = {
        state: "failed",
        detail: "Page script failed to initialize",
        updatedAt: Date.now(),
      };
      snapshot.overall = "failed";
      snapshot.updatedAt = Date.now();
      return snapshot;
    }

    if (!this.state.ready) {
      snapshot.components.pageBridge = {
        state: "initializing",
        detail: "Page script is initializing",
        updatedAt: Date.now(),
      };
      snapshot.overall = "initializing";
      snapshot.updatedAt = Date.now();
      return snapshot;
    }

    const health = this.state.page.health();
    const updatedAt = Date.now();

    snapshot.components.pageBridge = {
      state: "healthy",
      detail: "Page bridge is available",
      updatedAt,
    };
    snapshot.components.clientKey = {
      state: health.clientKey,
      detail:
        health.clientKey === "healthy"
          ? "Active game scope is ready"
          : "Active game scope is unavailable",
      updatedAt,
    };
    snapshot.components.interceptor = {
      state: health.interceptor,
      detail:
        health.interceptor === "healthy"
          ? "Request interception is active"
          : "Request interception is not active",
      updatedAt,
    };
    snapshot.overall =
      health.clientKey === "healthy" && health.interceptor !== "failed"
        ? health.interceptor
        : "degraded";
    snapshot.updatedAt = updatedAt;

    return snapshot;
  }

  public async getDataScope(): Promise<PageDataScope> {
    if (this.state.failed) {
      throw new Error("Page script failed to initialize");
    }
    if (!this.state.ready) {
      throw new Error("Page script is still initializing");
    }

    const info = await this.state.page.info();
    if (!Number.isSafeInteger(info.gameId) || info.gameId <= 0) {
      throw new Error("Current game is unavailable");
    }

    const { mapId, locationIds } = await this.state.page.dataScope();
    if (mapId !== null && (!Number.isSafeInteger(mapId) || mapId <= 0)) {
      throw new Error("Current map is unavailable");
    }
    if (
      !locationIds.every(
        (locationId) => Number.isSafeInteger(locationId) && locationId > 0
      )
    ) {
      throw new Error("Current map contains invalid locations");
    }

    return {
      gameId: Number(info.gameId),
      mapId,
      locationIds: Array.from(new Set(locationIds)),
    };
  }

  public async ping() {
    return "pong";
  }

  public async getPageType() {
    return getPageType();
  }
}

// A connected page answers immediately. Long waits mean no page is present.
const PAGE_SERVICE_TIMEOUT = 3000;

const pageService = createService({
  context: PageService,
  namespace: "PageService",
  heartbeatTimeout: PAGE_SERVICE_TIMEOUT,
  requestTimeout: PAGE_SERVICE_TIMEOUT,
});

namespace pageService {
  export type Instance = ProxyInstance<typeof PageService>;
}

export default pageService;
