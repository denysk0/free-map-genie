import assert from "node:assert/strict";
import test from "node:test";

import BackgroundAdapter from "../../src/common/messaging/adapters/background";
import PortAdapter from "../../src/common/messaging/adapters/port";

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

class LinkedPort {
  public readonly onMessage = new BrowserEvent<(value: unknown) => void>();
  public readonly onDisconnect = new BrowserEvent<() => void>();
  public peer?: LinkedPort;
  public disconnected = false;

  public constructor(
    public readonly name: string,
    public readonly sender?: {
      frameId: number;
      url: string;
      tab: { id: number; url: string };
    }
  ) {}

  public postMessage(value: unknown) {
    if (this.disconnected) {
      throw new Error("Attempting to use a disconnected port object");
    }
    this.peer?.onMessage.emit(value);
  }

  public disconnect() {
    if (this.disconnected) return;
    this.disconnected = true;
    this.onDisconnect.emit();
    if (this.peer && !this.peer.disconnected) {
      this.peer.disconnected = true;
      this.peer.onDisconnect.emit();
    }
  }
}

class RuntimeHarness {
  public readonly runtime = {
    onConnect: new BrowserEvent<(port: LinkedPort) => void>(),
    lastError: undefined,
    getURL: () => "moz-extension://test/",
    connect: ({ name }: { name: string }) => this.connect(name),
  };

  public readonly tabs = {
    onRemoved: new BrowserEvent<(tabId: number) => void>(),
    query: async () => [this.activeTab],
  };

  private readonly connections = new Set<LinkedPort>();
  private readonly activeTab = {
    id: 7,
    url: "https://mapgenie.io/test/maps/world",
  };

  private connect(name: string) {
    const pagePort = new LinkedPort(name);
    const backgroundPort = new LinkedPort(name, {
      frameId: 0,
      url: this.activeTab.url,
      tab: this.activeTab,
    });

    pagePort.peer = backgroundPort;
    backgroundPort.peer = pagePort;
    this.connections.add(pagePort);
    setTimeout(() => this.runtime.onConnect.emit(backgroundPort), 0);
    return pagePort;
  }

  public disconnectAllPorts() {
    Array.from(this.connections).forEach((port) => port.disconnect());
    this.connections.clear();
  }
}

const message = (id: string) => ({
  id,
  type: "invoke" as const,
  sender: "user" as const,
  path: ["ping"],
  namespace: "TestService",
  timeStamp: Date.now(),
  args: [],
});

const waitFor = async (predicate: () => boolean, timeout = 500) => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeout) {
      throw new Error("Timed out waiting for condition");
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

test("reconnect keeps the tab session and restores message flow", async () => {
  const harness = new RuntimeHarness();
  const originalBrowser = (globalThis as any).browser;
  (globalThis as any).browser = {
    runtime: harness.runtime,
    tabs: harness.tabs,
  };

  const background = new BackgroundAdapter();
  const port = new PortAdapter();
  const sessions: { sessionId: string; tabSessionId?: string }[] = [];
  const received: string[] = [];
  port.onSession((session) => sessions.push(session));
  background.onMessage((value) => received.push((value as any).id));

  try {
    await waitFor(() => sessions.length === 1);

    harness.disconnectAllPorts();

    await waitFor(() => sessions.length === 2);

    assert.notEqual(sessions[1].sessionId, sessions[0].sessionId);
    assert.equal(sessions[1].tabSessionId, sessions[0].tabSessionId);

    port.sendMessage(message("after-reconnect"));
    await waitFor(() => received.includes("after-reconnect"));
  } finally {
    port.disconnect();
    background.disconnect();
    (globalThis as any).browser = originalBrowser;
  }
});

test("background restart yields a fresh session and restores message flow", async () => {
  const harness = new RuntimeHarness();
  const originalBrowser = (globalThis as any).browser;
  (globalThis as any).browser = {
    runtime: harness.runtime,
    tabs: harness.tabs,
  };

  let background = new BackgroundAdapter();
  const port = new PortAdapter();
  const sessions: { sessionId: string; tabSessionId?: string }[] = [];
  const received: string[] = [];
  port.onSession((session) => sessions.push(session));
  background.onMessage((value) => received.push((value as any).id));

  try {
    await waitFor(() => sessions.length === 1);

    background.disconnect();
    harness.disconnectAllPorts();

    background = new BackgroundAdapter();
    background.onMessage((value) => received.push((value as any).id));

    await waitFor(() => sessions.length === 2);

    assert.notEqual(sessions[1].sessionId, sessions[0].sessionId);
    assert.notEqual(sessions[1].tabSessionId, sessions[0].tabSessionId);

    port.sendMessage(message("after-background-restart"));
    await waitFor(() => received.includes("after-background-restart"));
  } finally {
    port.disconnect();
    background.disconnect();
    (globalThis as any).browser = originalBrowser;
  }
});
