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
