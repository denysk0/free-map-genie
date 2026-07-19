import assert from "node:assert/strict";
import test from "node:test";

import {
  getMapgenieTabIdsFor,
  isDomainAllowedFor,
} from "../../src/common/mapgenie/scope";

const domains = ["mapgenie.io", "rdr2map.com"];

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
