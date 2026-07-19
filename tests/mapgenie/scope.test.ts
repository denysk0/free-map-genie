import assert from "node:assert/strict";
import test from "node:test";

import manifest from "../../modules/mapgenie/domains.json";
import {
  getMapgenieTabIdsFor,
  isDomainAllowedFor,
} from "../../src/common/mapgenie/scope";

const domains = ["mapgenie.io", "rdr2map.com"];
const manifestDomains = manifest.domains;

test("ships content scripts on both MapGenie host variants", () => {
  assert.ok(manifestDomains.includes("mapgenie.io"));
  assert.ok(manifestDomains.includes("www.mapgenie.io"));
});

test("accepts configured MapGenie domains only", () => {
  assert.equal(isDomainAllowedFor(domains, "https://mapgenie.io/game/maps/map"), true);
  assert.equal(isDomainAllowedFor(domains, "https://www.mapgenie.io/game/maps/map"), true);
  assert.equal(isDomainAllowedFor(domains, "https://rdr2map.com/"), true);
  assert.equal(isDomainAllowedFor(domains, "http://mapgenie.io/"), false);
  assert.equal(isDomainAllowedFor(domains, "https://mapgenie.io.evil.test/"), false);
});

test("selects every open MapGenie tab once", () => {
  assert.deepEqual(
    getMapgenieTabIdsFor(domains, [
      { id: 1, url: "https://mapgenie.io/game/maps/map" },
      { id: 2, url: "https://rdr2map.com/" },
      { id: 1, url: "https://www.mapgenie.io/game/guides/guide" },
      { id: 3, url: "https://example.com/" },
      { url: "https://mapgenie.io/" },
    ]),
    [1, 2]
  );
});
