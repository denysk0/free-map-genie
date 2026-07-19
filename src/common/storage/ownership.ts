const noteFields = [
  "title",
  "description",
  "color",
  "category",
  "latitude",
  "longitude",
] as const;

interface ScopedKey {
  gameId: number;
  userId: number;
}

interface ScopedNote {
  game_id: number;
  user_id: number;
  map_id: number;
}

interface ScopedPreset {
  game_id: number;
  user_id: number;
}

interface ScopedPresetOrder {
  game_id: number;
  user_id: number;
}

export const sanitizeNoteUpdates = (updates: Partial<MG.Note>) =>
  Object.fromEntries(
    noteFields
      .filter((field) => updates[field] !== undefined)
      .map((field) => [field, updates[field]])
  );

export const validatePresetOrdering = (
  ordering: number[],
  ownedIds: readonly number[]
) => {
  if (new Set(ordering).size !== ordering.length) {
    throw new Error("Preset order contains duplicate IDs");
  }
  const owned = new Set(ownedIds);
  if (ordering.some((id) => id >= 0 && !owned.has(id))) {
    throw new Error("Preset order contains a preset from another profile");
  }
};

export const assertNoteOwnership = (
  key: ScopedKey,
  note: ScopedNote,
  mapId?: number
) => {
  if (note.game_id !== key.gameId || note.user_id !== key.userId) {
    throw new Error("Note does not belong to the active profile");
  }
  if (mapId !== undefined && note.map_id !== mapId) {
    throw new Error("Note does not belong to the active map");
  }
};

export const assertPresetOwnership = (key: ScopedKey, preset: ScopedPreset) => {
  if (preset.game_id !== key.gameId || preset.user_id !== key.userId) {
    throw new Error("Preset does not belong to the active profile");
  }
};

export const assertPresetOrderOwnership = (
  key: ScopedKey,
  ordering: ScopedPresetOrder
) => {
  if (ordering.game_id !== key.gameId || ordering.user_id !== key.userId) {
    throw new Error("Preset does not belong to the active profile");
  }
};
