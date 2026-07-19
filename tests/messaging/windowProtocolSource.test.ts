import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const windowProtocol = readFileSync(
  new URL("../../src/common/messaging/core/windowProtocol.ts", import.meta.url),
  "utf8"
);

test("window protocol allows health snapshots through the validated page provider path", () => {
  assert.match(windowProtocol, /getHealthSnapshot: noArgs/);
  assert.match(windowProtocol, /"getHealthSnapshot"/);
});

test("window protocol allows the legacy migration reader and import payload", () => {
  assert.match(windowProtocol, /LegacyMigrationService/);
  assert.match(windowProtocol, /readActiveGame/);
  assert.match(windowProtocol, /isLegacyMigrationPayload/);
});
