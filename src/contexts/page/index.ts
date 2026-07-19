import { onPageSession } from "@/common/messaging/contexts/window";

import {
  MapgenieAdBlocker,
  getPageType,
  type PageType,
} from "@/common/mapgenie";
import { waitForProperty } from "@/common/object";

import pageService from "@/services/page.service";
import extensionService from "@/services/extension.service";
import backendService from "@/services/backend.service";
import {
  getCurrentFrameScope,
  isSupportedFrameScope,
} from "@/contexts/content/frameScope";

import { HomePage } from "./pages/home";
import { GameHomePage } from "./pages/game-home";
import { MapPage } from "./pages/map";
import { GuidePage } from "./pages/guide";
import { LoginPage } from "./pages/login";

const FMG = Symbol.for("FMG");
const PAGE_STATUS_EVENT = "fmg:page-status";

declare global {
  interface Window {
    [FMG]?: boolean;
  }
}

const getPageScript = async (pageType: PageType) => {
  switch (pageType) {
    case "home":
      return new HomePage();
    case "game-home":
      return new GameHomePage();
    case "map":
      return new MapPage();
    case "guide":
      return new GuidePage();
    case "login":
      return new LoginPage();
    default:
      return null;
  }
};

const checkReload = () => {
  if (FMG in window) {
    window.location.reload();
    return true;
  } else {
    window[FMG] = true;
    return false;
  }
};

const getAuthTokenFromHeaders = (headers: unknown) => {
  if (!headers || typeof headers !== "object") return null;
  const record = headers as Record<string, unknown>;
  const authorization = record.Authorization ?? record.authorization;
  if (typeof authorization !== "string") return null;
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
};

const installAuthSessionCapture = async (
  backend: backendService.Instance,
  signal?: AbortSignal
) => {
  let axios: Window["axios"];
  let lastToken: string | null = null;
  try {
    axios = await waitForProperty(window, "axios", 10000, signal);
  } catch (error) {
    logger.debug("Could not install auth session capture.", error);
    return () => {};
  }

  const syncAuthToken = async (headers: unknown) => {
    const token = getAuthTokenFromHeaders(headers);
    if (!token || token === lastToken) return;
    lastToken = token;
    await backend.setAuthToken(token);
  };

  await syncAuthToken(axios?.defaults?.headers?.common);

  const interceptor = axios?.interceptors?.request.use((config) => {
    void syncAuthToken(config.headers).catch((error) => {
      logger.debug("Could not update auth session from a page request.", error);
    });
    return config;
  });

  return () => {
    if (interceptor !== undefined) {
      axios?.interceptors?.request.eject(interceptor);
    }
  };
};

const initializeBackendUserState = async (
  backend: backendService.Instance,
  pageType: PageType
) => {
  const gameId = window.game?.id;
  if (gameId) {
    try {
      await backend.updateUser(gameId);
    } catch (err) {
      logger.debug("Could not refresh MapGenie account profile.", err);
    }
  }

  if (pageType === "map" || pageType === "guide") {
    await backend.ensureActiveProfile();
  }
};

export default defineUnlistedScript(async () => {
  const extension = extensionService.use();
  let failed: boolean = false;
  let pageType: PageType = "unknown";
  let pageScript: Awaited<ReturnType<typeof getPageScript>> = null;
  let pageState: import("@/services/page.service").PageState | null = null;
  let stopped = false;
  let offSession: (() => void) | undefined;
  let stopAuthCapture = () => {};

  const setStage = (stage: string) => {
    document.documentElement.dataset.fmgStage = stage;
  };

  const publishStatus = (status: "injected" | "ready" | "failed") => {
    document.documentElement.dataset.fmgStatus = status;
    window.dispatchEvent(
      new CustomEvent(PAGE_STATUS_EVENT, {
        detail: { status },
      })
    );
  };

  // Confirms injection to the content script. Full init reports separately.
  publishStatus("injected");

  const stopPage = async () => {
    if (stopped) return;
    stopped = true;
    offSession?.();
    offSession = undefined;
    stopAuthCapture();
    stopAuthCapture = () => {};
    MapgenieAdBlocker.cancel();
    await pageScript?.stop();
  };

  window.addEventListener("pagehide", stopPage, { once: true });

  try {
    setStage("frame-scope");
    if (!isSupportedFrameScope(getCurrentFrameScope())) {
      return;
    }

    const backend = backendService.use();
    setStage("page-type");
    pageType = await getPageType();
    pageScript = await getPageScript(pageType);

    if (!pageScript) {
      return;
    }

    pageState = { failed: false, ready: false, page: pageScript };
    pageService.provide(pageState);

    setStage("auth-capture");
    stopAuthCapture = await installAuthSessionCapture(backend);

    setStage("backend-profile");
    await initializeBackendUserState(backend, pageType);

    if (checkReload()) return;

    logger.log(`Initializing page ${pageType} script.`);

    MapgenieAdBlocker.start();
    MapgenieAdBlocker.removePrivacyPopup();

    setStage("page-start");
    await pageScript.start();
    pageState.ready = true;

    let initialSession = true;
    let reconnecting = Promise.resolve();
    offSession = onPageSession(() => {
      if (initialSession) {
        initialSession = false;
        return;
      }
      reconnecting = reconnecting
        .then(async () => {
          if (stopped) return;
          await initializeBackendUserState(backend, pageType);
          await pageScript?.reconnect();
        })
        .catch((error) => {
          if (!stopped) logger.error("Page reconnect failed.", error);
        });
    });

    logger.log(`Page ${pageType} script initialized.`);
    setStage("ready");
    publishStatus("ready");
  } catch (err) {
    failed = true;
    setStage("failed");
    if (pageState) pageState.failed = true;
    logger.error(`Page ${pageType} script failed to initialize.`, err);
    await stopPage();
  } finally {
    if (failed) {
      publishStatus("failed");
    }
    if (failed) {
      extension.showFatalState("FMG could not initialize this page.");
    } else {
      await extension.unmountLoadingOverlay();
    }
  }
});
