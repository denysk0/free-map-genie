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
  const missing = Object.entries(bookmark)
    .map(([name, element]) => (element ? name : null))
    .filter((name) => name === null)
    .join(", ");

  if (missing) {
    logger.error(
      "Missing required meta tags for bookmark creation, missing: " + missing,
      window.location.href
    );

    throw new Error(
      "Missing required meta tags for bookmark creation, missing: " + missing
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

  return {
    url: urlMeta?.content || null,
    title: titleMeta?.content || null,
    preview: imageMeta?.content || null,
    icon: iconLink?.href || null,
  };
};

const getPreviewForMap = (preview: ImageUrl | null): ImageUrl | null => {
  if (window.mapData?.maps.length! <= 1) {
    return preview;
  }

  const map = window.mapData!.map;
  const game = window.game!;
  const url = `https://cdn.mapgenie.io/images/games/${game.slug}/maps/${map.slug}.jpg`;

  const fallback = typeof preview === "string" ? preview : preview?.fallback;

  return fallback ? { url, fallback } : null;
};

export interface PageState {
  failed: boolean;
  page: Page;
}

export interface PageDataScope {
  gameId: number;
  mapId: number | null;
  locationIds: number[];
}

export class PageService {
  private readonly failed: boolean;
  private readonly page: Page;

  constructor({ failed, page }: PageState) {
    this.failed = failed;
    this.page = page;
  }

  public async createBookmark(): Promise<Bookmark> {
    if (this.failed) {
      throw new Error("Page script failed to initialize");
    }

    let { url, title, preview, icon } = getPageInfoFromHead();

    const params = new URLSearchParams(window.location.search);
    const fmgMapId = params.get("fmgMapId");

    const mapId = fmgMapId ?? window.mapData?.map.id;

    if (mapId) {
      const map = window.mapData!.map;
      if (mapId != map.id) {
        throw new Error("Map ID mismatch");
      }

      const game = window.game!;

      preview = getPreviewForMap(preview);

      if (game.title !== map.title) {
        title = game.title + " | " + map.title;
      } else {
        title = game.title;
      }
    }

    if (fmgMapId) {
      url = `${url}?fmgMapId=${fmgMapId}`;
    }

    const bookmark = { url, preview, title, icon };
    validateBookmark(bookmark);

    const pageType = await getPageType();

    return {
      ...bookmark,
      pageType: pageType,
      createdAt: String(Date.now()),
    };
  }

  public async getInfo(): Promise<Record<string, any>> {
    if (this.failed) {
      return {
        state: "crashed",
      };
    }

    const info = await this.page.info();
    return {
      pageType: await getPageType(),
      state: "running",
      ...info,
    };
  }

  public async getHealthSnapshot() {
    const snapshot = createEmptyHealthSnapshot();

    if (this.failed) {
      snapshot.components.pageBridge = {
        state: "failed",
        detail: "Page script failed to initialize",
        updatedAt: Date.now(),
      };
      snapshot.overall = "failed";
      snapshot.updatedAt = Date.now();
      return snapshot;
    }

    const health = this.page.health();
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
    if (this.failed) {
      throw new Error("Page script failed to initialize");
    }

    const info = await this.page.info();
    if (!Number.isSafeInteger(info.gameId) || info.gameId <= 0) {
      throw new Error("Current game is unavailable");
    }

    const { mapId, locationIds } = await this.page.dataScope();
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
