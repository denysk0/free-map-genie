import { setupOneWayBridge } from "../core/bridge";
import { Adapter } from "../core/adapter";
import { nanoid } from "nanoid";
import {
  createPortMessageEnvelope,
  createPortSessionEnvelope,
  isPortMessageEnvelope,
} from "../core/portProtocol";
import { isGameScopeAllowed } from "../../mapgenie/scope";

import type { Message } from "../core/message";
import type { OnMessageCallback } from "../core/adapter";

import type { Browser } from "wxt/browser";

export interface BackgroundMessage extends Message {
  tab?: Browser.tabs.Tab;
}

interface RuntimeSession {
  id: string;
  tabSessionId?: string;
}

interface TabSession {
  id: string;
  url: string;
  topClientId?: string;
  gameId?: number;
  mapId?: number | null;
}

export default class BackgroundAdapter extends Adapter {
  private readonly ports: Record<string, Set<Browser.runtime.Port>> = {};
  private readonly sessions = new Map<Browser.runtime.Port, RuntimeSession>();
  private readonly tabSessions = new Map<string, TabSession>();
  private readonly callbacks: Set<OnMessageCallback> = new Set();
  private lastMapgenieTabId?: number;

  private readonly onConnect = (port: Browser.runtime.Port) => {
    this.handlePort(port);
  };

  private readonly onTabRemoved = (tabId: number) => {
    this.tabSessions.delete(String(tabId));
    delete this.ports[String(tabId)];
    if (this.lastMapgenieTabId === tabId) {
      this.lastMapgenieTabId = undefined;
    }
  };

  private readonly onTabActivated = ({ tabId }: { tabId: number }) => {
    if (this.tabSessions.has(String(tabId))) {
      this.lastMapgenieTabId = tabId;
    }
  };

  public constructor() {
    super();

    setupOneWayBridge({
      name: "background",
      from: this,
      to: this,
    });

    browser.runtime.onConnect.addListener(this.onConnect);
    browser.tabs.onRemoved.addListener(this.onTabRemoved);
    browser.tabs.onActivated?.addListener(this.onTabActivated);
  }

  private async getActiveTab(): Promise<Browser.tabs.Tab | undefined> {
    const active = await browser.tabs
      .query({ active: true, currentWindow: true })
      .then((tabs) => tabs[0]);
    if (active?.id !== undefined && this.tabSessions.has(String(active.id))) {
      this.lastMapgenieTabId = active.id;
      return active;
    }
    if (
      this.lastMapgenieTabId === undefined ||
      typeof browser.tabs.get !== "function"
    ) {
      return active;
    }
    try {
      const fallback = await browser.tabs.get(this.lastMapgenieTabId);
      if (
        fallback?.id !== undefined &&
        this.tabSessions.has(String(fallback.id))
      ) {
        return fallback;
      }
    } catch {
      this.lastMapgenieTabId = undefined;
    }
    return active;
  }

  private getKeyForTab(tab?: Browser.tabs.Tab) {
    return tab?.id?.toString() ?? "";
  }

  public isValidMessage(message: any): message is BackgroundMessage {
    return super.isValidMessage(message);
  }

  private handlePort(port: Browser.runtime.Port) {
    const tab = port.sender?.tab;
    const key = this.getKeyForTab(tab);
    const sessionId = nanoid(32);
    const tabSession = this.getTabSession(port, key);
    const runtimeSession = {
      id: sessionId,
      tabSessionId: tabSession?.id,
    };

    this.sessions.set(port, runtimeSession);
    port.postMessage(
      createPortSessionEnvelope(sessionId, runtimeSession.tabSessionId)
    );

    port.onMessage.addListener(async (value: unknown) => {
      if (
        !isPortMessageEnvelope(
          value,
          runtimeSession.id,
          runtimeSession.tabSessionId
        )
      ) {
        return;
      }
      const message = value.message as BackgroundMessage;
      if (!this.isCurrentTabSession(key, runtimeSession)) return;
      if (!this.bindMessageScope(message, key)) return;

      message.tab = tab;

      this.callbacks.forEach((cb) => cb(message));
    });

    port.onDisconnect.addListener(() => {
      this.ports[key]?.delete(port);
      this.sessions.delete(port);
    });

    this.ports[key] ??= new Set();
    this.ports[key].add(port);
  }

  private getTabSession(port: Browser.runtime.Port, key: string) {
    if (!key) return;

    const senderUrl = port.sender?.url ?? "";
    const extensionRoot = browser.runtime.getURL("");
    const isTopPage =
      port.sender?.frameId === 0 && !senderUrl.startsWith(extensionRoot);
    if (isTopPage && port.sender?.tab?.id !== undefined) {
      this.lastMapgenieTabId = port.sender.tab.id;
    }

    const existing = this.tabSessions.get(key);
    if (!existing) {
      this.tabSessions.set(key, {
        id: nanoid(32),
        url: port.sender?.tab?.url || senderUrl,
        topClientId: isTopPage ? port.name : undefined,
      });
    } else if (isTopPage && existing.topClientId === undefined) {
      existing.topClientId = port.name;
      existing.url = senderUrl || existing.url;
    } else if (isTopPage && existing.topClientId !== port.name) {
      this.tabSessions.set(key, {
        id: nanoid(32),
        url: senderUrl || port.sender?.tab?.url || "",
        topClientId: port.name,
      });
    }
    return this.tabSessions.get(key)!;
  }

  private isCurrentTabSession(key: string, session: RuntimeSession) {
    if (!key) return session.tabSessionId === undefined;
    return this.tabSessions.get(key)?.id === session.tabSessionId;
  }

  private getMessageGameId(message: BackgroundMessage) {
    if (message.type !== "invoke") return;
    if (message.namespace === "BackendService" && message.sender === "user") {
      if (message.path[0] === "migrateActiveGame") return message.args?.[1];
      if (
        [
          "addActiveNote",
          "addActivePreset",
          "deleteActiveNote",
          "deleteActivePreset",
          "getActiveGameData",
          "markActiveLocationFound",
          "reorderActivePresets",
          "trackActiveCategory",
          "updateActiveNote",
          "updateUser",
        ].includes(message.path[0])
      ) {
        return message.args?.[0];
      }
    }
    if (
      message.namespace === "PageService" &&
      message.sender === "provider" &&
      message.path[0] === "getDataScope" &&
      typeof message.data === "object" &&
      message.data !== null
    ) {
      return (message.data as Record<string, unknown>).gameId;
    }
  }

  private bindMessageScope(message: BackgroundMessage, key: string) {
    if (!key) return true;
    const gameId = this.getMessageGameId(message);
    if (gameId === undefined) return true;
    if (!Number.isSafeInteger(gameId) || Number(gameId) <= 0) return false;

    const session = this.tabSessions.get(key);
    if (!session) return false;
    if (!isGameScopeAllowed(session.url, Number(gameId))) return false;
    if (session.gameId === undefined) session.gameId = Number(gameId);
    if (session.gameId !== gameId) return false;

    if (
      message.namespace === "PageService" &&
      message.sender === "provider" &&
      message.path[0] === "getDataScope"
    ) {
      const mapId = (message.data as Record<string, unknown>).mapId;
      if (mapId !== null && !Number.isSafeInteger(mapId)) return false;
      if (
        !isGameScopeAllowed(
          session.url,
          session.gameId,
          mapId as number | null
        )
      ) {
        return false;
      }
      session.mapId = mapId as number | null;
    }
    return true;
  }

  public onMessage(callback: OnMessageCallback) {
    this.callbacks.add(callback);

    return () => {
      this.callbacks.delete(callback);
    };
  }

  public async sendMessage(message: BackgroundMessage) {
    const tab = message.tab ?? (await this.getActiveTab());
    const key = this.getKeyForTab(tab);

    this.ports[""]?.forEach((port) => {
      this.sendToPort(port, message);

      // Drain runtime.lastError.
      const _ = browser.runtime.lastError;
    });

    if (key) {
      this.ports[key]?.forEach((port) => {
        this.sendToPort(port, message);

        // Drain runtime.lastError.
        const _ = browser.runtime.lastError;
      });
    }
  }

  private sendToPort(port: Browser.runtime.Port, message: BackgroundMessage) {
    const session = this.sessions.get(port);
    if (!session) return;
    port.postMessage(
      createPortMessageEnvelope(session.id, message, session.tabSessionId)
    );
  }

  public disconnect() {
    browser.runtime.onConnect.removeListener(this.onConnect);
    browser.tabs.onRemoved.removeListener(this.onTabRemoved);
    browser.tabs.onActivated?.removeListener(this.onTabActivated);
    this.sessions.clear();
    this.tabSessions.clear();
    this.lastMapgenieTabId = undefined;
  }
}
