import { nanoid } from "nanoid";

import { Adapter } from "../core/adapter";
import {
  createPortMessageEnvelope,
  isPortMessageEnvelope,
  isPortSessionEnvelope,
} from "../core/portProtocol";

import type { OnMessageCallback } from "../core/adapter";
import type { Message } from "../core/message";

export interface PortSession {
  sessionId: string;
  tabSessionId?: string;
}

export default class PortAdapter extends Adapter {
  private static readonly MAX_QUEUE_SIZE = 256;
  private static readonly MIN_RECONNECT_DELAY = 100;
  private static readonly MAX_RECONNECT_DELAY = 5000;

  private readonly id: string;

  private port?: Browser.runtime.Port;
  private sessionId?: string;
  private tabSessionId?: string;
  private closed = false;
  private reconnectDelay = PortAdapter.MIN_RECONNECT_DELAY;
  private reconnectHandle?: ReturnType<typeof setTimeout>;
  private readonly queue: Message[] = [];

  private readonly callbacks: Set<(message: any) => any> = new Set();
  private readonly sessionCallbacks = new Set<(session: PortSession) => void>();

  public constructor() {
    super();

    this.id = nanoid();

    this.connect();
  }

  private connect() {
    if (this.closed || this.port) return;
    if (this.reconnectHandle !== undefined) {
      clearTimeout(this.reconnectHandle);
      this.reconnectHandle = undefined;
    }
    this.sessionId = undefined;
    this.tabSessionId = undefined;

    try {
      const port = browser.runtime.connect({ name: this.id });
      this.port = port;
      port.onMessage.addListener((value: unknown) => {
        if (this.port === port) this.handleMessage(value);
      });
      port.onDisconnect.addListener(() => {
        const _ = browser.runtime.lastError;
        if (this.port !== port) return;
        this.port = undefined;
        this.sessionId = undefined;
        this.tabSessionId = undefined;
        this.scheduleReconnect();
      });
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.closed || this.reconnectHandle !== undefined) return;
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(
      this.reconnectDelay * 2,
      PortAdapter.MAX_RECONNECT_DELAY
    );
    this.reconnectHandle = setTimeout(() => {
      this.reconnectHandle = undefined;
      this.connect();
    }, delay);
  }

  private handleMessage(value: unknown) {
    if (isPortSessionEnvelope(value)) {
      this.reconnectDelay = PortAdapter.MIN_RECONNECT_DELAY;
      this.sessionId = value.sessionId;
      this.tabSessionId = value.tabSessionId;
      this.sessionCallbacks.forEach((callback) =>
        callback({
          sessionId: value.sessionId,
          tabSessionId: value.tabSessionId,
        })
      );
      this.flushQueue();
      return;
    }
    if (
      !isPortMessageEnvelope(value, this.sessionId, this.tabSessionId)
    ) {
      return;
    }
    this.callbacks.forEach((cb) => cb(value.message));
  }

  private flushQueue() {
    if (!this.port || !this.sessionId) return;
    const queued = this.queue.splice(0);
    queued.forEach((message) => this.postMessage(message));
  }

  private enqueue(message: Message) {
    if (this.queue.some((queued) => queued.id === message.id)) return;
    if (this.queue.length >= PortAdapter.MAX_QUEUE_SIZE) {
      throw new Error("Runtime message queue is full");
    }
    this.queue.push(message);
  }

  private postMessage(message: Message) {
    if (!this.port || !this.sessionId) {
      this.enqueue(message);
      return;
    }
    this.port.postMessage(
      createPortMessageEnvelope(this.sessionId, message, this.tabSessionId)
    );
  }

  public onMessage(cb: OnMessageCallback) {
    this.callbacks.add(cb);

    return () => {
      this.callbacks.delete(cb);
    };
  }

  public onSession(callback: (session: PortSession) => void) {
    this.sessionCallbacks.add(callback);
    if (this.sessionId) {
      callback({
        sessionId: this.sessionId,
        tabSessionId: this.tabSessionId,
      });
    }
    return () => this.sessionCallbacks.delete(callback);
  }

  public sendMessage(message: Message) {
    try {
      this.postMessage(message);
    } catch (e) {
      if (
        e instanceof Error &&
        (e.message.includes("disconnected port") ||
          e.message.includes("Receiving end does not exist"))
      ) {
        this.port = undefined;
        this.sessionId = undefined;
        this.tabSessionId = undefined;
        this.enqueue(message);
        this.scheduleReconnect();
        return;
      }
      throw e;
    }
  }

  public disconnect() {
    this.closed = true;
    if (this.reconnectHandle !== undefined) {
      clearTimeout(this.reconnectHandle);
      this.reconnectHandle = undefined;
    }
    this.callbacks.clear();
    this.sessionCallbacks.clear();
    this.queue.splice(0);
    this.sessionId = undefined;
    this.tabSessionId = undefined;
    const port = this.port;
    this.port = undefined;
    port?.disconnect();
  }
}
