import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const authSource = readFileSync(
  new URL("../../src/common/auth.ts", import.meta.url),
  "utf8"
);

test("stores auth state in session storage and exposes restore logic", () => {
  assert.match(authSource, /browser\?\.storage\?\.session/);
  assert.match(authSource, /const AUTH_TOKEN_KEY = "fmg\.authToken"/);
  assert.match(authSource, /export const restoreAuthToken = async \(\)/);
  assert.match(authSource, /await area\.set\(\{ \[AUTH_TOKEN_KEY\]: token \}\)/);
  assert.match(authSource, /await area\.remove\(AUTH_TOKEN_KEY\)/);
});
