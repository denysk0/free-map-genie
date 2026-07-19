import { isValidMessage } from "./message";

import type { Message } from "./message";

export interface PortSessionEnvelope {
  channel: "fmg-port";
  version: 1;
  type: "session";
  sessionId: string;
  tabSessionId?: string;
}

export interface PortMessageEnvelope {
  channel: "fmg-port";
  version: 1;
  type: "message";
  sessionId: string;
  tabSessionId?: string;
  message: Message;
}

export type PortEnvelope = PortSessionEnvelope | PortMessageEnvelope;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const isSessionId = (value: unknown): value is string =>
  typeof value === "string" && value.length >= 16 && value.length <= 128;

export const isPortSessionEnvelope = (
  value: unknown
): value is PortSessionEnvelope =>
  isRecord(value) &&
  value.channel === "fmg-port" &&
  value.version === 1 &&
  value.type === "session" &&
  isSessionId(value.sessionId) &&
  (value.tabSessionId === undefined || isSessionId(value.tabSessionId));

export const isPortMessageEnvelope = (
  value: unknown,
  sessionId?: string,
  tabSessionId?: string
): value is PortMessageEnvelope =>
  isRecord(value) &&
  value.channel === "fmg-port" &&
  value.version === 1 &&
  value.type === "message" &&
  isSessionId(value.sessionId) &&
  (sessionId === undefined || value.sessionId === sessionId) &&
  value.tabSessionId === tabSessionId &&
  isValidMessage(value.message);

export const createPortSessionEnvelope = (
  sessionId: string,
  tabSessionId?: string
): PortSessionEnvelope => ({
  channel: "fmg-port",
  version: 1,
  type: "session",
  sessionId,
  tabSessionId,
});

export const createPortMessageEnvelope = (
  sessionId: string,
  message: Message,
  tabSessionId?: string
): PortMessageEnvelope => ({
  channel: "fmg-port",
  version: 1,
  type: "message",
  sessionId,
  tabSessionId,
  message,
});
