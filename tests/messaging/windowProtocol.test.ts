import assert from "node:assert/strict";
import test from "node:test";

import { isValidMessage } from "../../src/common/messaging/core/message";
import { isAllowedWindowMessage } from "../../src/common/messaging/core/windowProtocol";

const message = (overrides: Record<string, unknown> = {}) => ({
  id: "request-id",
  type: "invoke",
  sender: "user",
  path: ["getActiveGameData"],
  namespace: "BackendService",
  timeStamp: Date.now(),
  args: [],
  ...overrides,
});

test("accepts a valid message", () => {
  assert.equal(isValidMessage(message()), true);
});

test("rejects malformed message fields", () => {
  assert.equal(isValidMessage(message({ id: "" })), false);
  assert.equal(isValidMessage(message({ type: "execute" })), false);
  assert.equal(isValidMessage(message({ sender: "page" })), false);
  assert.equal(isValidMessage(message({ path: "getData" })), false);
  assert.equal(isValidMessage(message({ timeStamp: Number.NaN })), false);
  assert.equal(
    isValidMessage(message({ timeStamp: Date.now() - 120_001 })),
    false
  );
  assert.equal(
    isValidMessage(message({ timeStamp: Date.now() + 10_001 })),
    false
  );
});

test("rejects unsafe provider paths", () => {
  assert.equal(isValidMessage(message({ path: ["constructor"] })), false);
  assert.equal(isValidMessage(message({ path: ["__proto__"] })), false);
  assert.equal(isValidMessage(message({ path: ["profiles", "clear"] })), true);
});

test("enforces sender for control messages", () => {
  assert.equal(
    isValidMessage(message({ type: "ping", sender: "provider", path: [] })),
    false
  );
  assert.equal(
    isValidMessage(message({ type: "pong", sender: "user", path: [] })),
    false
  );
});

test("allows the map page API", () => {
  assert.equal(
    isAllowedWindowMessage(
      message({ args: [1] }),
      "page"
    ),
    true
  );
  assert.equal(
    isAllowedWindowMessage(
      message({ sender: "provider", path: ["getActiveGameData"] }),
      "content"
    ),
    true
  );
  assert.equal(
    isAllowedWindowMessage(
      message({ path: ["openStorage"], args: [] }),
      "page"
    ),
    true
  );
  assert.equal(
    isAllowedWindowMessage(
      message({
        namespace: "LegacyMigrationService",
        path: ["readActiveGame"],
        args: ["mapgenie.io", 1, 0],
      }),
      "page"
    ),
    true
  );
});

test("validates method arguments", () => {
  assert.equal(isAllowedWindowMessage(message(), "page"), false);
  assert.equal(
    isAllowedWindowMessage(message({ args: [0] }), "page"),
    false
  );
  assert.equal(
    isAllowedWindowMessage(message({ args: [1, -1] }), "page"),
    false
  );
  assert.equal(
    isAllowedWindowMessage(
      message({
        path: ["migrateActiveGame"],
        args: [
          "mapgenie.io",
          1,
          {
            domain: "mapgenie.io",
            gameId: 1,
            legacyUserId: 0,
            source: "indexeddb",
            recordCount: 1,
            checksum: "a".repeat(64),
            data: {
              locations: { 1: true },
              trackedCategoryIds: [],
              presets: [],
              presetOrdering: [],
              notes: [],
            },
          },
        ],
      }),
      "page"
    ),
    true
  );
});

test("rejects unsafe result payloads", () => {
  let value: Record<string, unknown> = { ok: true };
  for (let depth = 0; depth < 9; depth += 1) value = { value };

  assert.equal(
    isAllowedWindowMessage(
      message({ sender: "provider", data: value }),
      "content"
    ),
    false
  );
});

test("rejects unknown services and methods", () => {
  assert.equal(
    isAllowedWindowMessage(message({ namespace: "StorageService" }), "page"),
    false
  );
  assert.equal(
    isAllowedWindowMessage(message({ path: ["addGuestProfile"] }), "page"),
    false
  );
  assert.equal(
    isAllowedWindowMessage(message({ path: ["getData", "call"] }), "page"),
    false
  );
});

test("rejects page supplied bridge hops", () => {
  assert.equal(
    isAllowedWindowMessage(
      message({ args: [1], hops: ["user::invoke::content-script"] }),
      "page"
    ),
    false
  );
});

test("allows only page providers in the reverse direction", () => {
  assert.equal(
    isAllowedWindowMessage(
      message({ namespace: "PageService", path: ["getInfo"] }),
      "content"
    ),
    true
  );
  assert.equal(
    isAllowedWindowMessage(
      message({ namespace: "BackendService", path: ["getProfiles"] }),
      "content"
    ),
    false
  );
  assert.equal(
    isAllowedWindowMessage(
      message({ namespace: "ClientService", path: ["clearGame"] }),
      "content"
    ),
    false
  );
  assert.equal(
    isAllowedWindowMessage(
      message({ namespace: "PageService", path: ["getHealthSnapshot"] }),
      "content"
    ),
    true
  );
});
