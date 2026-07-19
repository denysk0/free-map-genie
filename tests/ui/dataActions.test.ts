import assert from "node:assert/strict";
import test from "node:test";

import { getDataActionAvailability } from "../../src/common/ui/dataActions";

test("requires only a profile for all-games export", () => {
  const actions = getDataActionAvailability({
    pageType: "unknown",
    hasActiveProfile: true,
    authenticated: false,
  });
  assert.equal(actions.exportAll, true);
  assert.equal(actions.exportGame, false);
  assert.equal(actions.accountImport, false);
});

test("requires a valid page session for current-game actions", () => {
  const guide = getDataActionAvailability({
    pageType: "guide",
    hasActiveProfile: true,
    authenticated: true,
  });
  assert.equal(guide.accountImport, true);
  assert.equal(guide.exportGame, true);
  assert.equal(guide.clearGame, true);
  assert.equal(guide.clearMap, false);

  const map = getDataActionAvailability({
    pageType: "map",
    hasActiveProfile: true,
    authenticated: false,
  });
  assert.equal(map.accountImport, false);
  assert.equal(map.clearMap, true);
});

test("disables data mutations without an active profile", () => {
  assert.deepEqual(
    getDataActionAvailability({
      pageType: "map",
      hasActiveProfile: false,
      authenticated: true,
    }),
    {
      accountImport: false,
      exportAll: false,
      exportGame: false,
      clearMap: false,
      clearGame: false,
    }
  );
});
