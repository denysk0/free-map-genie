import { isValidMessage } from "../message";
import { Adapter } from "../adapter";

import type { Message } from "../message";
import type { OnMessageCallback } from "../adapter";

export default class DedupeAdapter extends Adapter {
  private adapter: Adapter;

  private readonly recentMessageIds: Map<string, number> = new Map();
  private readonly callbacks: Set<OnMessageCallback> = new Set();

  private readonly ttl: number;
  private readonly maxEntries: number;

  public constructor(adapter: Adapter, ttl = 120_000, maxEntries = 2048) {
    super();

    this.adapter = adapter;
    this.ttl = ttl;
    this.maxEntries = maxEntries;

    this.adapter.onMessage((message) => this.handleMessage(message));
  }

  private messageHash(message: Message) {
    return [message.id, message.sender].join("::");
  }

  private forwardMessage(message: Message) {
    this.callbacks.forEach((cb) => cb(message));
  }

  private handleMessage(message: any) {
    if (!isValidMessage(message)) return;

    const hash = this.messageHash(message);
    const now = Date.now();
    const expiresAt = this.recentMessageIds.get(hash);
    if (expiresAt !== undefined) {
      if (expiresAt > now) return;
      this.recentMessageIds.delete(hash);
    }

    if (this.recentMessageIds.size >= this.maxEntries) {
      const oldest = this.recentMessageIds.keys().next().value;
      if (oldest !== undefined) this.recentMessageIds.delete(oldest);
    }
    this.recentMessageIds.set(hash, now + this.ttl);

    this.forwardMessage(message);
  }

  public sendMessage(message: any) {
    this.adapter.sendMessage(message);
  }

  public onMessage(cb: OnMessageCallback) {
    this.callbacks.add(cb);

    return () => {
      this.callbacks.delete(cb);
    };
  }

  public disconnect() {
    this.adapter.disconnect();
    this.callbacks.clear();
    this.recentMessageIds.clear();
  }
}
