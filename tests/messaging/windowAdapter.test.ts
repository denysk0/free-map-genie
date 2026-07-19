import assert from "node:assert/strict";
import test from "node:test";

import WindowAdapter from "../../src/common/messaging/adapters/window";

class TestWindow {
  public readonly location = { origin: "https://mapgenie.io" };
  private listeners = new Set<(event: MessageEvent) => void>();

  public addEventListener(_type: string, listener: EventListener) {
    this.listeners.add(listener as (event: MessageEvent) => void);
  }

  public removeEventListener(_type: string, listener: EventListener) {
    this.listeners.delete(listener as (event: MessageEvent) => void);
  }

  public postMessage(data: unknown, targetOrigin: string) {
    assert.equal(targetOrigin, this.location.origin);
    const event = {
      data,
      source: this,
      origin: this.location.origin,
    } as unknown as MessageEvent;
    this.listeners.forEach((listener) => listener(event));
  }
}

const message = () => ({
  id: "request-id",
  type: "invoke" as const,
  sender: "user" as const,
  path: ["getActiveGameData"],
  namespace: "BackendService",
  timeStamp: Date.now(),
  args: [3],
});

test("queues page messages until the document session is ready", () => {
  const win = new TestWindow();
  const content = new WindowAdapter("content", win as unknown as Window);
  const page = new WindowAdapter("page", win as unknown as Window);
  let received = 0;
  content.onMessage(() => received++);

  page.sendMessage(message());
  assert.equal(received, 0);

  content.setSession("1234567890abcdef");
  assert.equal(received, 1);
});

test("rejects messages from an old document session", () => {
  const win = new TestWindow();
  const content = new WindowAdapter("content", win as unknown as Window);
  const page = new WindowAdapter("page", win as unknown as Window);
  let received = 0;
  content.onMessage(() => received++);

  content.setSession("1234567890abcdef");
  content.setSession("fedcba0987654321");
  win.postMessage(
    {
      channel: "fmg",
      version: 1,
      type: "message",
      source: ["react"],
      sessionId: "1234567890abcdef",
      message: message(),
    },
    win.location.origin
  );

  assert.equal(received, 0);
  page.disconnect();
  content.disconnect();
});

test("notifies the page only when the session changes", () => {
  const win = new TestWindow();
  const content = new WindowAdapter("content", win as unknown as Window);
  const page = new WindowAdapter("page", win as unknown as Window);
  const sessions: string[] = [];
  page.onSession((sessionId) => sessions.push(sessionId));

  content.setSession("1234567890abcdef");
  content.setSession("1234567890abcdef");
  content.setSession("fedcba0987654321");

  assert.deepEqual(sessions, ["1234567890abcdef", "fedcba0987654321"]);
  page.disconnect();
  content.disconnect();
});
