import assert from "node:assert/strict";
import test from "node:test";

import {
  isDomainAllowedFor,
  isGameScopeAllowedFor,
} from "../../src/common/mapgenie/scope";

const scopes = [
  {
    id: 1,
    origin: "https://rdr2map.com",
    pathname: "/",
    mapIds: [1],
  },
  {
    id: 3,
    origin: "https://mapgenie.io",
    pathname: "/skyrim",
    mapIds: [3, 18],
  },
];

test("matches vanity domains", () => {
  assert.equal(
    isGameScopeAllowedFor(scopes, "https://www.rdr2map.com/maps/rdr2", 1, 1),
    true
  );
});

test("matches shared domain paths", () => {
  assert.equal(
    isGameScopeAllowedFor(scopes, "https://mapgenie.io/skyrim/maps/skyrim", 3),
    true
  );
  assert.equal(
    isGameScopeAllowedFor(scopes, "https://mapgenie.io/fallout/maps/world", 3),
    false
  );
});

test("rejects maps outside the game", () => {
  assert.equal(
    isGameScopeAllowedFor(scopes, "https://mapgenie.io/skyrim", 3, 18),
    true
  );
  assert.equal(
    isGameScopeAllowedFor(scopes, "https://mapgenie.io/skyrim", 3, 99),
    false
  );
});

test("allows only cached HTTPS domains", () => {
  const domains = ["mapgenie.io", "rdr2map.com"];

  assert.equal(
    isDomainAllowedFor(domains, "https://www.rdr2map.com/maps/rdr2"),
    true
  );
  assert.equal(isDomainAllowedFor(domains, "http://rdr2map.com"), false);
  assert.equal(isDomainAllowedFor(domains, "https://example.com"), false);
});
