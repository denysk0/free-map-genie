import assert from "node:assert/strict";
import test from "node:test";

import { Adapter } from "../../src/common/messaging/core/adapter";
import DedupeAdapter from "../../src/common/messaging/core/adapters/dedupe";

class TestAdapter extends Adapter {
  private callbacks = new Set<(message: unknown) => void>();

  public emit(message: unknown) {
    this.callbacks.forEach((callback) => callback(message));
  }

  public sendMessage() {}

  public onMessage(callback: (message: unknown) => void) {
    this.callbacks.add(callback);
    return () => this.callbacks.delete(callback);
  }

  public disconnect() {
    this.callbacks.clear();
  }
}

const message = (id: string) => ({
  id,
  type: "invoke",
  sender: "user",
  path: ["ping"],
  namespace: "TestService",
  timeStamp: Date.now(),
  args: [],
});

test("drops duplicate messages for the full ttl", () => {
  const source = new TestAdapter();
  const adapter = new DedupeAdapter(source, 60_000);
  let received = 0;
  adapter.onMessage(() => received++);

  source.emit(message("same"));
  source.emit(message("same"));

  assert.equal(received, 1);
});

test("bounds retained message identifiers", () => {
  const source = new TestAdapter();
  const adapter = new DedupeAdapter(source, 60_000, 2);
  let received = 0;
  adapter.onMessage(() => received++);

  source.emit(message("one"));
  source.emit(message("two"));
  source.emit(message("three"));
  source.emit(message("one"));

  assert.equal(received, 4);
});
