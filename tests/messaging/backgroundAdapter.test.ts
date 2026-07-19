import assert from "node:assert/strict";
import test from "node:test";

import BackgroundAdapter from "../../src/common/messaging/adapters/background";

class BrowserEvent<T extends (...args: any[]) => void> {
  private readonly listeners = new Set<T>();

  public addListener(listener: T) {
    this.listeners.add(listener);
  }

  public removeListener(listener: T) {
    this.listeners.delete(listener);
  }

  public emit(...args: Parameters<T>) {
    this.listeners.forEach((listener) => listener(...args));
  }
}

class FakePort {
  public readonly onMessage = new BrowserEvent<(value: unknown) => void>();
  public readonly onDisconnect = new BrowserEvent<() => void>();
  public readonly sent: any[] = [];
  public readonly sender = {
    frameId: 0,
    url: "https://mapgenie.io/test/maps/world",
    tab: { id: 7, url: "https://mapgenie.io/test/maps/world" },
  };

  public constructor(public readonly name: string) {}

  public postMessage(value: unknown) {
    this.sent.push(value);
  }
}

test("keeps a tab session across reconnects and rotates it on navigation", () => {
  const onConnect = new BrowserEvent<(port: FakePort) => void>();
  const onRemoved = new BrowserEvent<(tabId: number) => void>();
  (globalThis as any).browser = {
    runtime: {
      onConnect,
      getURL: () => "chrome-extension://test/",
    },
    tabs: {
      onRemoved,
      query: async () => [],
    },
  };

  const adapter = new BackgroundAdapter();
  const first = new FakePort("same-client");
  onConnect.emit(first);
  const firstTabSession = first.sent[0].tabSessionId;

  first.onDisconnect.emit();
  const reconnected = new FakePort("same-client");
  onConnect.emit(reconnected);
  assert.equal(reconnected.sent[0].tabSessionId, firstTabSession);
  assert.notEqual(reconnected.sent[0].sessionId, first.sent[0].sessionId);

  const navigated = new FakePort("new-client");
  onConnect.emit(navigated);
  assert.notEqual(navigated.sent[0].tabSessionId, firstTabSession);

  adapter.disconnect();
});

test("routes extension-page requests to the last connected MapGenie tab", async () => {
  const onConnect = new BrowserEvent<(port: FakePort) => void>();
  const onRemoved = new BrowserEvent<(tabId: number) => void>();
  const onActivated = new BrowserEvent<(info: { tabId: number }) => void>();
  const mapTab = { id: 7, url: "https://rdr2map.com/" };
  (globalThis as any).browser = {
    runtime: {
      lastError: undefined,
      onConnect,
      getURL: () => "moz-extension://test/",
    },
    tabs: {
      get: async (tabId: number) => (tabId === mapTab.id ? mapTab : undefined),
      onActivated,
      onRemoved,
      query: async () => [
        { id: 99, url: "moz-extension://test/dataManager.html" },
      ],
    },
  };

  const adapter = new BackgroundAdapter();
  const mapPort = new FakePort("map-client");
  (mapPort as any).sender.tab = mapTab;
  (mapPort as any).sender.url = mapTab.url;
  onConnect.emit(mapPort);

  const extensionPort = new FakePort("extension-client");
  (extensionPort as any).sender = {
    frameId: 0,
    url: "moz-extension://test/dataManager.html",
  };
  onConnect.emit(extensionPort);

  mapPort.sent.splice(0);
  extensionPort.sent.splice(0);
  await adapter.sendMessage({
    id: "request-id",
    type: "invoke",
    sender: "user",
    path: ["getHealthSnapshot"],
    namespace: "PageService",
    timeStamp: Date.now(),
    args: [],
  });

  assert.equal(mapPort.sent.length, 1);
  assert.equal(extensionPort.sent.length, 1);
  assert.equal(mapPort.sent[0].message.id, "request-id");
  adapter.disconnect();
});
