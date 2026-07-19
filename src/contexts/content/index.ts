import "@/common/messaging/contexts/contentScript";

import { ExtensionSettings } from "@/common/extension/settings";
import { getPageType } from "@/common/mapgenie";
import {
  getCurrentFrameScope,
  isMiniMapSearch,
  isSupportedFrameScope,
} from "./frameScope";

import extensionService from "@/services/extension.service";
import legacyMigrationService from "@/services/legacyMigration.service";
import { contentLoggerService } from "@/services/logger.service";

const PAGE_STATUS_EVENT = "fmg:page-status";

const showFallbackError = () => {
  const existing = document.getElementById("fmg-fatal-state");
  if (existing) return;
  const container = document.createElement("div");
  container.id = "fmg-fatal-state";
  container.setAttribute("role", "alert");
  Object.assign(container.style, {
    position: "fixed",
    inset: "12px 12px auto 12px",
    zIndex: "2147483647",
    padding: "16px",
    color: "white",
    background: "#7d1d1d",
    borderRadius: "8px",
    font: "16px system-ui",
  });
  const text = document.createElement("span");
  text.textContent = "FMG failed to start. ";
  const retry = document.createElement("button");
  retry.textContent = "Retry";
  retry.addEventListener("click", () => window.location.reload());
  container.append(text, retry);
  (document.body ?? document.documentElement).append(container);
};

const shouldShowInlineFatal = () => {
  return window.self !== window.top || isMiniMapSearch(window.location.search);
};

export default defineContentScript({
  matches: ["<mapgenie_domains>"],
  allFrames: true,
  runAt: "document_start",
  async main() {
    const params = new URLSearchParams(window.location.search);
    if (params.has("fmgBackend")) return;
    if (!isSupportedFrameScope(getCurrentFrameScope())) return;

    const enabled = await ExtensionSettings.enabled.getValue();
    if (!enabled) {
      logger.log("Extension disabled.");
      return;
    }

    try {
      await injectScript("/earlylock-inject.js", { keepInDom: true });
    } catch (err) {
      logger.error("Failed to inject the early page script.", err);
      showFallbackError();
      return;
    }
    const page = await getPageType();
    if (page === "unknown") return;

    const extension = extensionService.provide();
    contentLoggerService.provide();
    legacyMigrationService.provide();
    let overlayMounted = false;
    let statusTimeout: number | undefined;
    const onPageStatus = (event: Event) => {
      const detail = (event as CustomEvent<{ status?: string }>).detail;
      if (statusTimeout !== undefined) {
        window.clearTimeout(statusTimeout);
        statusTimeout = undefined;
      }
      if (detail?.status !== "failed") return;
      if (shouldShowInlineFatal()) {
        showFallbackError();
      }
    };
    window.addEventListener(
      "pagehide",
      () => {
        if (statusTimeout !== undefined) {
          window.clearTimeout(statusTimeout);
          statusTimeout = undefined;
        }
        extension.unmountLoadingOverlay();
        extension.unmountPopup();
        window.removeEventListener(
          PAGE_STATUS_EVENT,
          onPageStatus as EventListener
        );
      },
      { once: true }
    );

    try {
      await extension.mountLoadingOverlay();
      overlayMounted = true;
      await extension.mountPopup();
      window.addEventListener(PAGE_STATUS_EVENT, onPageStatus as EventListener, {
        once: true,
      });
      await injectScript("/page.js", { keepInDom: true });
      statusTimeout = window.setTimeout(() => {
        statusTimeout = undefined;
        if (overlayMounted) {
          extension.showFatalState("FMG failed to start.");
        }
        if (shouldShowInlineFatal()) {
          showFallbackError();
        }
      }, 15000);
    } catch (err) {
      logger.error("Failed to inject the page script.", err);
      if (overlayMounted) {
        extension.showFatalState("FMG failed to start.");
      } else {
        showFallbackError();
      }
    } finally {
      if (statusTimeout === undefined) {
        window.removeEventListener(
          PAGE_STATUS_EVENT,
          onPageStatus as EventListener
        );
      }
    }
  },
});
