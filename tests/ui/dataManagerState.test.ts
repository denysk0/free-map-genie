import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const appSlice = readFileSync(
  new URL(
    "../../src/contexts/dataManager/store/features/app/appSlice.ts",
    import.meta.url
  ),
  "utf8"
);
const savesSlice = readFileSync(
  new URL(
    "../../src/contexts/dataManager/store/features/saves/savesSlice.ts",
    import.meta.url
  ),
  "utf8"
);

test("clears data manager loading after required style failure", () => {
  assert.match(appSlice, /injectIconFontAsync\.rejected/);
  assert.match(appSlice, /state\.loadingCount -= 1/);
  assert.match(appSlice, /Required icon styles could not be loaded/);
});

test("represents an empty import without stale selection", () => {
  assert.match(savesSlice, /state\.list = \[\]/);
  assert.match(savesSlice, /state\.selected = null/);
  assert.match(savesSlice, /state\.selectedGames = \{\}/);
});

test("clears import busy state after failure", () => {
  assert.match(savesSlice, /importSelectedSave\.rejected/);
  assert.match(savesSlice, /state\.busy = false/);
});
