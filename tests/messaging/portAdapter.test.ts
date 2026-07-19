import assert from "node:assert/strict";
import test from "node:test";

import PortAdapter from "../../src/common/messaging/adapters/port";
import { createPortSessionEnvelope } from "../../src/common/messaging/core/portProtocol";

class BrowserEvent<T extends (...args: any[]) => void> {
  private readonly listeners = new Set<T>();

  public addListener(listener: T) {
    this.listeners.add(listener);
  }

  public emit(...args: Parameters<T>) {
    this.listeners.forEach((listener) => listener(...args));
  }
}

class FakePort {
  public readonly onMessage = new BrowserEvent<(value: unknown) => void>();
  public readonly onDisconnect = new BrowserEvent<() => void>();
  public readonly sent: unknown[] = [];

  public postMessage(value: unknown) {
    this.sent.push(value);
  }

  public disconnect() {
    this.onDisconnect.emit();
  }
}

const message = {
  id: "queued-request",
  type: "invoke" as const,
  sender: "user" as const,
  path: ["ping"],
  namespace: "TestService",
  timeStamp: Date.now(),
  args: [],
};

test("reconnects with the same client and flushes queued messages", async () => {
  const ports: FakePort[] = [];
  const names: string[] = [];
  (globalThis as any).browser = {
    runtime: {
      lastError: undefined,
      connect: ({ name }: { name: string }) => {
        names.push(name);
        const port = new FakePort();
        ports.push(port);
        return port;
      },
    },
  };

  const adapter = new PortAdapter();
  ports[0].onMessage.emit(createPortSessionEnvelope("1234567890abcdef"));
  ports[0].disconnect();
  adapter.sendMessage(message);

  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(ports.length, 2);
  assert.equal(names[0], names[1]);
  assert.equal(ports[1].sent.length, 0);

  ports[1].onMessage.emit(createPortSessionEnvelope("fedcba0987654321"));
  assert.equal(ports[1].sent.length, 1);
  assert.deepEqual((ports[1].sent[0] as any).message, message);

  adapter.disconnect();
});

test("does not reconnect after intentional shutdown", async () => {
  const ports: FakePort[] = [];
  (globalThis as any).browser = {
    runtime: {
      lastError: undefined,
      connect: () => {
        const port = new FakePort();
        ports.push(port);
        return port;
      },
    },
  };

  const adapter = new PortAdapter();
  adapter.disconnect();
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.equal(ports.length, 1);
});
