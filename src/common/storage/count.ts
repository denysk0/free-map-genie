import type { UserData } from "./format";

export const countUserDataRecords = (data: UserData) =>
  Object.keys(data.locations).length +
  data.trackedCategoryIds.length +
  data.presets.length +
  data.presetOrdering.length +
  data.notes.length;

export const countGamesRecords = (games: Record<string, UserData>) =>
  Object.values(games).reduce((total, game) => total + countUserDataRecords(game), 0);
