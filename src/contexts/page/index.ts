import { onPageSession } from "@/common/messaging/contexts/window";

import {
  MapgenieAdBlocker,
  getPageType,
  getAuthToken,
  type PageType,
} from "@/common/mapgenie";

import pageService from "@/services/page.service";
import extensionService from "@/services/extension.service";
import backendService from "@/services/backend.service";

import { HomePage } from "./pages/home";
import { GameHomePage } from "./pages/game-home";
import { MapPage } from "./pages/map";
import { GuidePage } from "./pages/guide";
import { LoginPage } from "./pages/login";

const FMG = Symbol.for("FMG");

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

const initializeBackendUserState = async (
  backend: backendService.Instance,
  pageType: PageType
) => {
  const auth = getAuthToken();
  const gameId = window.game?.id;
  await backend.setAuthToken(auth);

  if (auth && gameId) {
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
  let stopped = false;
  let offSession: (() => void) | undefined;

  const stopPage = async () => {
    if (stopped) return;
    stopped = true;
    offSession?.();
    offSession = undefined;
    MapgenieAdBlocker.cancel();
    await pageScript?.stop();
  };

  window.addEventListener("pagehide", stopPage, { once: true });

  try {
    const backend = backendService.use();
    pageType = await getPageType();
    pageScript = await getPageScript(pageType);

    if (!pageScript) {
      return;
    }

    await initializeBackendUserState(backend, pageType);

    // Reload if script was already injected
    if (checkReload()) return;

    logger.log(`Initializing page ${pageType} script.`);

    MapgenieAdBlocker.start();
    MapgenieAdBlocker.removePrivacyPopup();

    await pageScript.start();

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
  } catch (err) {
    failed = true;
    logger.error(`Page ${pageType} script failed to initialize.`, err);
    await stopPage();
  } finally {
    if (failed) {
      extension.showFatalState("FMG could not initialize this page.");
    } else {
      await extension.unmountLoadingOverlay();
    }
  }

  if (pageScript) {
    pageService.provide({ failed, page: pageScript });
  }
});
