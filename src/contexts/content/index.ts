import "@/common/messaging/contexts/contentScript";

import { ExtensionSettings } from "@/common/extension/settings";
import { getPageType } from "@/common/mapgenie";

import { Popup } from "./ui/Popup";

import extensionService from "@/services/extension.service";
import { contentLoggerService } from "@/services/logger.service";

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

export default defineContentScript({
  matches: ["<mapgenie_domains>"],
  allFrames: true,
  runAt: "document_start",
  async main() {
    const params = new URLSearchParams(window.location.search);
    if (params.has("fmgBackend")) return;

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
    window.addEventListener(
      "pagehide",
      () => {
        extension.unmountLoadingOverlay();
        extension.unmountPopup();
      },
      { once: true }
    );

    let overlayMounted = false;
    try {
      await extension.mountLoadingOverlay();
      overlayMounted = true;
      await extension.mountPopup();
      await injectScript("/page.js", { keepInDom: true });
    } catch (err) {
      logger.error("Failed to inject the page script.", err);
      if (overlayMounted) {
        extension.showFatalState("FMG failed to start.");
      } else {
        showFallbackError();
      }
    }
  },
});
