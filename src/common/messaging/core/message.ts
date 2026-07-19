export type MessageType = "invoke" | "callback" | "ping" | "pong";

export type MessageSender = "provider" | "user";

export interface Message<T = any> {
  id: string;
  type: MessageType;
  sender: MessageSender;
  path: string[];
  namespace: string;
  timeStamp: number;
  args?: any[];
  callbackIds?: string[];
  hops?: string[];
  data?: T;
  error?: string;
}

const messageTypes: ReadonlySet<MessageType> = new Set([
  "invoke",
  "callback",
  "ping",
  "pong",
]);

const messageSenders: ReadonlySet<MessageSender> = new Set([
  "provider",
  "user",
]);

const blockedPathParts = new Set(["__proto__", "constructor", "prototype"]);
const maxMessageAge = 120_000;
const maxClockSkew = 10_000;

const isString = (value: unknown): value is string =>
  typeof value === "string";

const isBoundedString = (value: unknown, maxLength: number) =>
  isString(value) && value.length > 0 && value.length <= maxLength;

const isStringArray = (value: unknown, maxLength: number) =>
  Array.isArray(value) &&
  value.length <= maxLength &&
  value.every((entry) => isBoundedString(entry, 128));

export function isValidMessage<M extends Message>(
  value?: unknown
): value is M {
  if (typeof value !== "object" || value === null) return false;

  const message = value as Partial<Message>;

  if (!isBoundedString(message.id, 128)) return false;
  if (!messageTypes.has(message.type as MessageType)) return false;
  if (!messageSenders.has(message.sender as MessageSender)) return false;
  if (!isBoundedString(message.namespace, 128)) return false;
  if (!Number.isFinite(message.timeStamp)) return false;
  const age = Date.now() - message.timeStamp!;
  if (age > maxMessageAge || age < -maxClockSkew) return false;
  if (!isStringArray(message.path, 16)) return false;
  const path = message.path as string[];
  if (path.some((part) => blockedPathParts.has(part))) return false;
  if (message.args !== undefined && !Array.isArray(message.args)) return false;
  if (
    message.callbackIds !== undefined &&
    !isStringArray(message.callbackIds, 64)
  ) {
    return false;
  }
  if (message.hops !== undefined && !isStringArray(message.hops, 32)) {
    return false;
  }
  if (message.error !== undefined && !isString(message.error)) return false;

  if (message.type === "ping" && message.sender !== "user") return false;
  if (
    (message.type === "pong" || message.type === "callback") &&
    message.sender !== "provider"
  ) {
    return false;
  }

  return true;
}
