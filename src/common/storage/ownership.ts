const noteFields = [
  "title",
  "description",
  "color",
  "category",
  "latitude",
  "longitude",
] as const;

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
