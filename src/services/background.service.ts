import { ExtensionSettings } from "@/common/extension/settings";
import { getMapgenieTabIds } from "@/common/mapgenie/scope";
import { createService, type ProxiedObject } from "@/common/messaging";

import { WindowManager } from "@/common/windowManager";

class BackgroundService {
  private readonly windowManager = new WindowManager();

  // Stagger reloads so several open tabs do not hit MapGenie at once.
  private scheduleTabReloads(tabIds: number[]) {
    const spacing = 400;
    tabIds.forEach((tabId, index) => {
      setTimeout(
        () => {
          void browser.tabs.reload(tabId).catch((error) => {
            logger.error("Failed to reload a MapGenie tab.", error);
          });
        },
        100 + index * spacing
      );
    });
  }

  public async getActiveTab(): Promise<Browser.tabs.Tab | undefined> {
    const tabs = await browser.tabs.query({
      active: true,
      currentWindow: true,
    });
    return tabs[0] ?? undefined;
  }

  public async reloadActiveTab(): Promise<void> {
    const tab = await this.getActiveTab();
    if (tab?.id !== undefined) {
      this.scheduleTabReloads([tab.id]);
    }
  }

  public async reloadMapgenieTabs(): Promise<void> {
    const tabs = await browser.tabs.query({});
    this.scheduleTabReloads(getMapgenieTabIds(tabs));
  }

  public async setExtensionEnabled(enabled: boolean) {
    await ExtensionSettings.enabled.setValue(enabled);
    const tab = await this.getActiveTab();
    if (tab?.id !== undefined) {
      const tabId = tab.id;
      setTimeout(() => {
        void browser.tabs.reload(tabId).catch((error) => {
          logger.error("Failed to reload the active tab.", error);
        });
      }, 100);
    }
    return enabled;
  }

  public async getExtensionEnabled() {
    return ExtensionSettings.enabled.getValue();
  }

  public async openDataManager() {
    const url = browser.runtime.getURL("dataManager.html");
    try {
      await this.windowManager.open(url, {
        focused: true,
        width: 1000,
        height: 800,
      });
    } catch (error) {
      logger.debug("Popup window is unavailable.", error);
      await browser.tabs.create({ url });
    }
  }

  public async closeDataManager() {
    await this.windowManager.close(browser.runtime.getURL("dataManager.html"));
  }
}

const backgroundService = createService({
  context: BackgroundService,
  namespace: "BackgroundService",
  heartbeatTimeout: import.meta.env.SERVICE_TIMEOUT,
});

namespace backgroundService {
  export type Instance = ProxiedObject<BackgroundService>;
}

export default backgroundService;
