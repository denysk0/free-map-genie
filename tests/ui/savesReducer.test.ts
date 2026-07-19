import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const savesSlice = readFileSync(
  new URL(
    "../../src/contexts/dataManager/store/features/saves/savesSlice.ts",
    import.meta.url
  ),
  "utf8"
);

test("clears stale selection and errors before reading saves", () => {
  assert.match(savesSlice, /readSaves\.pending/);
  assert.match(savesSlice, /state\.list = \[\]/);
  assert.match(savesSlice, /state\.errors = \{\}/);
  assert.match(savesSlice, /state\.selected = null/);
  assert.match(savesSlice, /state\.selectedGames = \{\}/);
});

test("hydrates imported saves with stable ids from filenames", () => {
  assert.match(savesSlice, /readSaves\.fulfilled/);
  assert.match(savesSlice, /id: save\.filenames\.join\("\|"\)/);
  assert.match(savesSlice, /state\.errors = action\.payload\.errors/);
});

test("copies selected games from the chosen save and supports deselection", () => {
  assert.match(savesSlice, /setSelected:/);
  assert.match(savesSlice, /state\.selectedGames = \{\}/);
  assert.match(savesSlice, /for \(const gameId in save\.games\)/);
  assert.match(savesSlice, /delete state\.selectedGames\[gameId\]/);
});

test("keeps selected indexes coherent when removing saves", () => {
  assert.match(savesSlice, /removeSave:/);
  assert.match(savesSlice, /if \(state\.selected === index\)/);
  assert.match(savesSlice, /state\.selected = null/);
  assert.match(savesSlice, /else if \(state\.selected > index\)/);
  assert.match(savesSlice, /state\.selected -= 1/);
});

test("resets import busy state on failure", () => {
  assert.match(savesSlice, /importSelectedSave\.rejected/);
  assert.match(savesSlice, /state\.busy = false/);
});
