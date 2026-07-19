import { Adapter } from "../core/adapter";
import { isAllowedWindowMessage } from "../core/windowProtocol";

import type { OnMessageCallback } from "../core/adapter";
import type { WindowProtocolRole } from "../core/windowProtocol";

export interface WindowMessage {
  channel: "fmg";
  version: 1;
  type: "message";
  source: string[];
  sessionId: string;
  message: unknown;
}

interface WindowSessionRequest {
  channel: "fmg";
  version: 1;
  type: "session-request";
  source: string[];
}

interface WindowSession {
  channel: "fmg";
  version: 1;
  type: "session";
  source: string[];
  sessionId: string;
}

export default class WindowAdapter extends Adapter {
  private readonly win: Window;
  private readonly role: WindowProtocolRole;
  private readonly callbacks: Set<OnMessageCallback> = new Set();
  private readonly sessionCallbacks = new Set<(sessionId: string) => void>();
  private readonly queue: unknown[] = [];
  private sessionId?: string;

  private readonly messageHandler = (e: MessageEvent) => this.handleMessage(e);

  public constructor(role: WindowProtocolRole, window?: Window) {
    super();

    this.win = window ?? globalThis.window;
    this.role = role;

    this.win.addEventListener("message", this.messageHandler);
    if (this.role === "page") this.requestSession();
  }

  private handleMessage(e: MessageEvent) {
    if (e.source !== this.win) return;
    if (e.origin !== this.win.location.origin) return;
    if (this.isSessionRequest(e.data)) {
      if (this.role === "content") this.publishSession();
      return;
    }
    if (this.isWindowSession(e.data)) {
      if (this.role === "page") this.applySession(e.data.sessionId);
      return;
    }
    if (!this.isWindowMessage(e.data)) return;
    if (e.data.sessionId !== this.sessionId) return;

    const { message } = e.data;
    const senderRole = this.role === "page" ? "content" : "page";
    if (!isAllowedWindowMessage(message, senderRole)) return;

    this.callbacks.forEach((cb) => cb(message));
  }

  private isWindowMessage(data: unknown): data is WindowMessage {
    if (typeof data !== "object" || data === null) return false;

    const value = data as Partial<WindowMessage>;
    return (
      value.channel === "fmg" &&
      value.version === 1 &&
      value.type === "message" &&
      Array.isArray(value.source) &&
      value.source.length === 1 &&
      value.source[0] === "react" &&
      typeof value.sessionId === "string" &&
      value.sessionId.length >= 16 &&
      value.sessionId.length <= 128 &&
      value.message !== undefined
    );
  }

  private hasBaseEnvelope(data: unknown) {
    if (typeof data !== "object" || data === null) return false;
    const value = data as Record<string, unknown>;
    return (
      value.channel === "fmg" &&
      value.version === 1 &&
      Array.isArray(value.source) &&
      value.source.length === 1 &&
      value.source[0] === "react"
    );
  }

  private isSessionRequest(data: unknown): data is WindowSessionRequest {
    return (
      this.hasBaseEnvelope(data) &&
      (data as Record<string, unknown>).type === "session-request"
    );
  }

  private isWindowSession(data: unknown): data is WindowSession {
    if (!this.hasBaseEnvelope(data)) return false;
    const value = data as Record<string, unknown>;
    return (
      value.type === "session" &&
      typeof value.sessionId === "string" &&
      value.sessionId.length >= 16 &&
      value.sessionId.length <= 128
    );
  }

  private requestSession() {
    this.win.postMessage(
      {
        channel: "fmg",
        version: 1,
        type: "session-request",
        source: ["react"],
      } satisfies WindowSessionRequest,
      this.win.location.origin
    );
  }

  private publishSession() {
    if (!this.sessionId) return;
    this.win.postMessage(
      {
        channel: "fmg",
        version: 1,
        type: "session",
        source: ["react"],
        sessionId: this.sessionId,
      } satisfies WindowSession,
      this.win.location.origin
    );
  }

  private applySession(sessionId: string) {
    const changed = this.sessionId !== sessionId;
    this.sessionId = sessionId;
    const queued = this.queue.splice(0);
    queued.forEach((message) => this.sendMessage(message));
    if (changed) {
      this.sessionCallbacks.forEach((callback) => callback(sessionId));
    }
  }

  public setSession(sessionId: string) {
    if (this.role !== "content") return;
    this.applySession(sessionId);
    this.publishSession();
  }

  public onMessage(cb: OnMessageCallback) {
    this.callbacks.add(cb);

    return () => {
      this.callbacks.delete(cb);
    };
  }

  public onSession(callback: (sessionId: string) => void) {
    this.sessionCallbacks.add(callback);
    if (this.sessionId) callback(this.sessionId);
    return () => this.sessionCallbacks.delete(callback);
  }

  public sendMessage(message: unknown) {
    if (!isAllowedWindowMessage(message, this.role)) return;
    if (!this.sessionId) {
      if (this.queue.length < 256) this.queue.push(message);
      return;
    }

    this.win.postMessage(
      {
        channel: "fmg",
        version: 1,
        type: "message",
        source: ["react"],
        sessionId: this.sessionId,
        message,
      } satisfies WindowMessage,
      this.win.location.origin
    );
  }

  public disconnect() {
    this.callbacks.clear();
    this.sessionCallbacks.clear();
    this.queue.splice(0);
    this.sessionId = undefined;
    this.win.removeEventListener("message", this.messageHandler);
  }
}
