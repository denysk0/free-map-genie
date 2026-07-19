import assert from "node:assert/strict";
import test from "node:test";

import {
  assertNoteOwnership,
  assertPresetOrderOwnership,
  assertPresetOwnership,
  sanitizeNoteUpdates,
  validatePresetOrdering,
} from "../../src/common/storage/ownership";

test("keeps note ownership fields immutable", () => {
  const updates = sanitizeNoteUpdates({
    title: "Updated",
    map_id: 99,
    user_id: 77,
    id: "other",
  });

  assert.deepEqual(updates, { title: "Updated" });
});

test("accepts owned and demo preset IDs", () => {
  assert.doesNotThrow(() => validatePresetOrdering([-2, -1, 4, 8], [4, 8]));
});

test("rejects duplicate and foreign preset IDs", () => {
  assert.throws(() => validatePresetOrdering([4, 4], [4]), /duplicate/);
  assert.throws(() => validatePresetOrdering([4, 9], [4]), /another profile/);
});

test("rejects foreign note writes across profile, game, and map", () => {
  const key = { gameId: 3, userId: 7 };
  const note = { game_id: 3, user_id: 7, map_id: 11 };

  assert.doesNotThrow(() => assertNoteOwnership(key, note));
  assert.doesNotThrow(() => assertNoteOwnership(key, note, 11));
  assert.throws(
    () => assertNoteOwnership({ gameId: 4, userId: 7 }, note),
    /active profile/
  );
  assert.throws(
    () => assertNoteOwnership({ gameId: 3, userId: 8 }, note),
    /active profile/
  );
  assert.throws(() => assertNoteOwnership(key, note, 12), /active map/);
});

test("rejects foreign preset writes across profile and game", () => {
  const key = { gameId: 3, userId: 7 };
  const preset = { game_id: 3, user_id: 7 };
  const ordering = { game_id: 3, user_id: 7 };

  assert.doesNotThrow(() => assertPresetOwnership(key, preset));
  assert.doesNotThrow(() => assertPresetOrderOwnership(key, ordering));
  assert.throws(
    () => assertPresetOwnership({ gameId: 4, userId: 7 }, preset),
    /active profile/
  );
  assert.throws(
    () => assertPresetOwnership({ gameId: 3, userId: 8 }, preset),
    /active profile/
  );
  assert.throws(
    () => assertPresetOrderOwnership({ gameId: 4, userId: 7 }, ordering),
    /active profile/
  );
  assert.throws(
    () => assertPresetOrderOwnership({ gameId: 3, userId: 8 }, ordering),
    /active profile/
  );
});
