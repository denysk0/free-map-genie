import { Adapter } from "../core/adapter";
import { setupTwoWayBridge } from "../core/bridge";

import NoopAdapter from "../core/adapters/noop";
import WindowAdapter from "./window";
import PortAdapter from "./port";

import type { OnMessageCallback } from "../core/adapter";

export default class ContentScriptAdapter extends Adapter {
  private readonly portAdapter: PortAdapter;
  private readonly windowAdapter: NoopAdapter | WindowAdapter;

  public constructor() {
    super();

    this.portAdapter = new PortAdapter();

    if ("window" in globalThis) {
      const windowAdapter = new WindowAdapter("content");
      this.windowAdapter = windowAdapter;
      this.portAdapter.onSession(({ sessionId, tabSessionId }) => {
        windowAdapter.setSession(tabSessionId ?? sessionId);
      });

      setupTwoWayBridge("content-script", windowAdapter, this.portAdapter);
    } else {
      this.windowAdapter = new NoopAdapter();
    }
  }

  public onMessage(cb: OnMessageCallback) {
    this.portAdapter.onMessage(cb);
  }

  public sendMessage(message: any) {
    this.portAdapter.sendMessage(message);
  }

  public disconnect() {
    this.portAdapter.disconnect();
    this.windowAdapter.disconnect();
  }
}
