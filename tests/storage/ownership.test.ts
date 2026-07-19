import assert from "node:assert/strict";
import test from "node:test";

import {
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
