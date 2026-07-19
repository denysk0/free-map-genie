import assert from "node:assert/strict";
import test from "node:test";

import { Adapter } from "../../src/common/messaging/core/adapter";
import { ProviderMessenger } from "../../src/common/messaging/core/messengers/provider";

class TestAdapter extends Adapter {
  public sent: any[] = [];

  public sendMessage(message: unknown) {
    this.sent.push(message);
  }

  public onMessage() {}

  public disconnect() {}
}

const options = {
  namespace: "PageService",
  heartbeatCheck: false,
  heartbeatInterval: 250,
  heartbeatTimeout: 1000,
  requestTimeout: 1000,
};

const request = (type: "ping" | "invoke") => ({
  id: `${type}-id`,
  type,
  sender: "user" as const,
  path: type === "invoke" ? ["getPageType"] : [],
  namespace: "PageService",
  timeStamp: Date.now(),
  args: [],
  hops: ["user::invoke::background", "user::invoke::content-script"],
});

test("provider responses do not inherit request bridge hops", () => {
  const adapter = new TestAdapter();
  const provider = new ProviderMessenger(adapter, options);

  provider.pong(request("ping"));
  provider.respondInvokeSuccess(request("invoke"), "map");
  provider.respondInvokeFail(request("invoke"), new Error("failed"));

  assert.equal(adapter.sent.length, 3);
  for (const response of adapter.sent) {
    assert.equal(response.sender, "provider");
    assert.equal("hops" in response, false);
  }
  assert.equal(adapter.sent[0].type, "pong");
  assert.equal(adapter.sent[1].data, "map");
  assert.match(adapter.sent[2].error, /failed/);
});
