import assert from "node:assert/strict";
import test from "node:test";

import { Adapter } from "../../src/common/messaging/core/adapter";
import { UserMessenger } from "../../src/common/messaging/core/messengers/user";

class TestAdapter extends Adapter {
  public sent: any[] = [];
  private callbacks = new Set<(message: unknown) => void>();

  public sendMessage(message: unknown) {
    this.sent.push(message);
  }

  public emit(message: unknown) {
    this.callbacks.forEach((callback) => callback(message));
  }

  public onMessage(callback: (message: unknown) => void) {
    this.callbacks.add(callback);
    return () => this.callbacks.delete(callback);
  }

  public disconnect() {
    this.callbacks.clear();
  }
}

test("matches responses by request ID regardless of order", async () => {
  const adapter = new TestAdapter();
  const messenger = new UserMessenger(adapter, {
    namespace: "TestService",
    heartbeatCheck: false,
    heartbeatInterval: 250,
    heartbeatTimeout: 1000,
    requestTimeout: 1000,
  });

  const first = messenger.invoke(["first"], []);
  const second = messenger.invoke(["second"], []);
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(adapter.sent.length, 2);

  const [firstRequest, secondRequest] = adapter.sent;
  adapter.emit({
    ...secondRequest,
    sender: "provider",
    data: "second-result",
    timeStamp: Date.now(),
  });
  adapter.emit({
    ...firstRequest,
    sender: "provider",
    data: "first-result",
    timeStamp: Date.now(),
  });

  assert.deepEqual(await Promise.all([first, second]), [
    "first-result",
    "second-result",
  ]);
});

test("rejects requests that never receive a response", async () => {
  const adapter = new TestAdapter();
  const messenger = new UserMessenger(adapter, {
    namespace: "TestService",
    heartbeatCheck: false,
    heartbeatInterval: 250,
    heartbeatTimeout: 1000,
    requestTimeout: 20,
  });

  await assert.rejects(
    messenger.invoke(["missing"], []),
    /request timeout 20ms/
  );
});
