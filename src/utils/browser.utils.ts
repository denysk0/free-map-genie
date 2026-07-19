import extensionService from "@/services/extension.service";

import type { Browser, PublicPathLike } from "wxt/browser";

export class BrowserUtils {
  private static extension: extensionService.Instance;

  public static async getActiveTab(): Promise<Browser.tabs.Tab | undefined> {
    const [tab] = await browser.tabs.query({
      active: true,
      currentWindow: true,
    });
    return tab;
  }

  public static async getActiveTabId() {
    const tab = await this.getActiveTab();
    return tab?.id;
  }

  public static async getURL(path: string) {
    if (browser && "runtime" in browser) {
      return browser.runtime.getURL(path);
    }
    this.extension ??= extensionService.use();
    return this.extension.getURL(path);
  }

  public static async getCssUrl() {
    if (browser && "runtime" in browser) {
      return browser.runtime.getURL(
        `/content-scripts/${import.meta.env.ENTRYPOINT}.css`
      );
    }
    return this.getURL(`/assets/${import.meta.env.ENTRYPOINT}.css`);
  }
}

// Styles are optional. A missing load event must never block a UI surface.
export const injectStyle = async (path: PublicPathLike) => {
  return new Promise<void>((resolve) => {
    const link = document.createElement("link");
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve();
    };

    const timer = window.setTimeout(done, 3000);

    link.addEventListener("load", done);
    link.addEventListener("error", done);
    link.rel = "stylesheet";
    link.href = browser.runtime.getURL(path);

    (document.head ?? document.documentElement).append(link);

    if ((link.sheet as CSSStyleSheet | null) !== null) done();
  });
};
