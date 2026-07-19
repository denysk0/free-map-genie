import { isValidMessage } from "./message";

import type { Message } from "./message";

export type WindowProtocolRole = "content" | "page";

type ArgsValidator = (args: unknown[]) => boolean;

const noArgs: ArgsValidator = (args) => args.length === 0;
const blockedKeys = new Set(["__proto__", "constructor", "prototype"]);

const isInteger = (value: unknown): value is number =>
  Number.isSafeInteger(value);

const isPositiveInteger = (value: unknown) =>
  isInteger(value) && value > 0;

const isBoundedString = (value: unknown, maxLength = 4096) =>
  typeof value === "string" && value.length > 0 && value.length <= maxLength;

const isRecord = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

const isSafeValue = (value: unknown, depth = 0): boolean => {
  if (value === undefined || value === null) return true;
  if (typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return value.length <= 1_000_000;
  if (depth >= 8) return false;
  if (Array.isArray(value)) {
    return (
      value.length <= 100_000 &&
      value.every((entry) => isSafeValue(entry, depth + 1))
    );
  }
  if (!isRecord(value)) return false;

  const entries = Object.entries(value);
  return (
    entries.length <= 10_000 &&
    entries.every(
      ([key, entry]) =>
        key.length <= 128 &&
        !blockedKeys.has(key) &&
        isSafeValue(entry, depth + 1)
    )
  );
};

const isId = (value: unknown) =>
  isPositiveInteger(value) ||
  (typeof value === "string" && value.length > 0 && value.length <= 128);

const isNumberArray = (value: unknown) =>
  Array.isArray(value) &&
  value.length <= 100_000 &&
  value.every(isInteger);

const oneId: ArgsValidator = (args) => args.length === 1 && isId(args[0]);
const oneString: ArgsValidator = (args) =>
  args.length === 1 && isBoundedString(args[0]);
const onePositiveInteger: ArgsValidator = (args) =>
  args.length === 1 && isPositiveInteger(args[0]);

const pageUserArgs: Record<string, Record<string, ArgsValidator>> = {
  BackendService: {
    addActiveNote: (args) =>
      args.length === 2 &&
      isPositiveInteger(args[0]) &&
      isSafeValue(args[1]),
    addActivePreset: (args) =>
      args.length === 3 &&
      isPositiveInteger(args[0]) &&
      isSafeValue(args[1]) &&
      isNumberArray(args[2]),
    deleteActiveNote: (args) =>
      args.length === 2 &&
      isPositiveInteger(args[0]) &&
      isBoundedString(args[1], 128),
    deleteActivePreset: (args) =>
      args.length === 2 &&
      isPositiveInteger(args[0]) &&
      isPositiveInteger(args[1]),
    getActiveProfile: noArgs,
    getActiveGameData: onePositiveInteger,
    openStorage: noArgs,
    ensureActiveProfile: noArgs,
    isStoragePersisted: noArgs,
    markActiveLocationFound: (args) =>
      args.length === 3 &&
      isPositiveInteger(args[0]) &&
      isPositiveInteger(args[1]) &&
      typeof args[2] === "boolean",
    migrateActiveGame: (args) =>
      args.length === 2 &&
      isBoundedString(args[0], 253) &&
      isPositiveInteger(args[1]),
    reorderActivePresets: (args) =>
      args.length === 2 &&
      isPositiveInteger(args[0]) &&
      isNumberArray(args[1]),
    setAuthToken: (args) =>
      args.length === 1 &&
      (args[0] === null || isBoundedString(args[0], 16_384)),
    storageRequestPersist: noArgs,
    trackActiveCategory: (args) =>
      args.length === 3 &&
      isPositiveInteger(args[0]) &&
      isPositiveInteger(args[1]) &&
      typeof args[2] === "boolean",
    updateActiveNote: (args) =>
      args.length === 3 &&
      isPositiveInteger(args[0]) &&
      isBoundedString(args[1], 128) &&
      isSafeValue(args[2]),
    updateUser: onePositiveInteger,
  },
  ExtensionService: {
    getURL: oneString,
    unmountLoadingOverlay: noArgs,
  },
  MapgenieService: {
    fetchGame: oneId,
    fetchGameBySlug: oneString,
    fetchGames: noArgs,
    fetchHeatmaps: oneId,
    fetchMap: oneId,
    getDomainForGame: oneId,
    getMapImage: oneId,
  },
};

const pageProviderArgs: Record<string, Record<string, ArgsValidator>> = {
  PageService: {
    createBookmark: noArgs,
    getDataScope: noArgs,
    getHealthSnapshot: noArgs,
    getInfo: noArgs,
    getPageType: noArgs,
    ping: noArgs,
  },
};

const pageUsers: Record<string, ReadonlySet<string>> = {
  BackendService: new Set([
    "addActiveNote",
    "addActivePreset",
    "deleteActiveNote",
    "deleteActivePreset",
    "getActiveProfile",
    "getActiveGameData",
    "openStorage",
    "ensureActiveProfile",
    "isStoragePersisted",
    "markActiveLocationFound",
    "migrateActiveGame",
    "reorderActivePresets",
    "setAuthToken",
    "storageRequestPersist",
    "trackActiveCategory",
    "updateActiveNote",
    "updateUser",
  ]),
  ExtensionService: new Set(["getURL", "unmountLoadingOverlay"]),
  MapgenieService: new Set([
    "fetchGame",
    "fetchGameBySlug",
    "fetchGames",
    "fetchHeatmaps",
    "fetchMap",
    "getDomainForGame",
    "getMapImage",
  ]),
};

const pageProviders: Record<string, ReadonlySet<string>> = {
  PageService: new Set([
    "createBookmark",
    "getDataScope",
    "getHealthSnapshot",
    "getInfo",
    "getPageType",
    "ping",
  ]),
};

const matchesMethod = (
  message: Message,
  services: Record<string, ReadonlySet<string>>,
  validators: Record<string, Record<string, ArgsValidator>>
) => {
  const methods = services[message.namespace];
  if (!methods) return false;
  if (
    message.type === "ping" ||
    message.type === "pong" ||
    message.type === "callback"
  ) {
    return true;
  }
  if (message.path.length !== 1) return false;
  const method = message.path[0];
  if (!methods.has(method)) return false;

  if (message.type === "invoke" && message.sender === "user") {
    const validate = validators[message.namespace]?.[method];
    return !!validate && validate(message.args ?? []);
  }

  if (message.type === "invoke" && message.sender === "provider") {
    return message.error !== undefined || isSafeValue(message.data);
  }

  return true;
};

const isPageMessage = (message: Message) => {
  if (message.sender === "user") {
    return matchesMethod(message, pageUsers, pageUserArgs);
  }
  return matchesMethod(message, pageProviders, pageProviderArgs);
};

const isExtensionMessage = (message: Message) => {
  if (message.sender === "user") {
    return matchesMethod(message, pageProviders, pageProviderArgs);
  }
  return matchesMethod(message, pageUsers, pageUserArgs);
};

export const isAllowedWindowMessage = (
  value: unknown,
  senderRole: WindowProtocolRole
): value is Message => {
  if (!isValidMessage(value)) return false;
  if (senderRole === "page" && value.hops !== undefined) return false;
  return senderRole === "page"
    ? isPageMessage(value)
    : isExtensionMessage(value);
};
