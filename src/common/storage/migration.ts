import z from "zod";

import { countUserDataRecords } from "./count";
import { UserDataSchema, type UserData } from "./format";
import { LocalV1DataSchema } from "./databases/local/versions/v1.schema";
import { LocalV2MapDataSchema } from "./databases/local/versions/v2.schema";

const LegacyNoteTimestamp = "1970-01-01T00:00:00.000Z";

const PositiveInteger = z.number().int().positive();
const NonNegativeInteger = z.number().int().min(0);

const MigratedPresetSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  categories: z.array(PositiveInteger),
  order: z.number().int().optional(),
});

const MigratedNoteSchema = z.object({
  id: z.string().min(1).max(128),
  title: z.string(),
  description: z.string(),
  color: z.string().nullable(),
  latitude: z.number().finite(),
  longitude: z.number().finite(),
  category: z.number().int().nullable(),
  user_id: NonNegativeInteger,
  map_id: PositiveInteger,
  created_at: z.string(),
});

const MigratedUserDataSchema = z.object({
  locations: z.record(z.string(), z.boolean()),
  trackedCategoryIds: z.array(PositiveInteger),
  presets: z.array(MigratedPresetSchema),
  presetOrdering: z.array(z.number().int()),
  notes: z.array(MigratedNoteSchema),
});

export const LegacyIndexedDbRecordSchema = z.object({
  id: PositiveInteger,
  game_id: PositiveInteger,
  user_id: NonNegativeInteger,
});

export const LegacyIndexedDbPresetSchema = z.object({
  id: z.number().int(),
  game_id: PositiveInteger,
  user_id: NonNegativeInteger,
  title: z.string(),
  categories: z.array(PositiveInteger),
});

export const LegacyIndexedDbPresetOrderSchema = z.object({
  id: z.number().int(),
  game_id: PositiveInteger,
  user_id: NonNegativeInteger,
  order: NonNegativeInteger,
});

export const LegacyIndexedDbNoteSchema = z.object({
  id: z.string().min(1).max(128),
  game_id: PositiveInteger,
  user_id: NonNegativeInteger,
  map_id: PositiveInteger,
  title: z.string(),
  description: z.string(),
  color: z.string().nullable(),
  category: z.number().int().nullable(),
  latitude: z.number().finite(),
  longitude: z.number().finite(),
  created_at: z.string(),
});

export const LegacyMigrationSourceSchema = z.enum([
  "indexeddb",
  "localStorage-v2",
  "localStorage-v1",
]);

export const LegacyMigrationSnapshotSchema = z.object({
  domain: z.string().min(1).max(253),
  gameId: PositiveInteger,
  legacyUserId: NonNegativeInteger,
  source: LegacyMigrationSourceSchema,
  recordCount: NonNegativeInteger,
  checksum: z.string().length(64),
  data: UserDataSchema,
});

export type LegacyMigrationSnapshot = z.infer<
  typeof LegacyMigrationSnapshotSchema
>;
export type LegacyMigrationSource = z.infer<typeof LegacyMigrationSourceSchema>;

const sortNumbers = (values: Iterable<number>) => Array.from(values).sort((a, b) => a - b);

const sortChecklistEntries = (entries: Iterable<number>) =>
  Object.fromEntries(sortNumbers(entries).map((id) => [String(id), true] as const));

const normalizePreset = (preset: z.infer<typeof MigratedPresetSchema>) => ({
  id: preset.id,
  title: preset.title,
  categories: sortNumbers(new Set(preset.categories)),
});

const normalizeNote = (note: z.infer<typeof MigratedNoteSchema>) => ({
  id: note.id,
  title: note.title,
  description: note.description,
  color: note.color,
  latitude: note.latitude,
  longitude: note.longitude,
  category: note.category,
  user_id: note.user_id,
  map_id: note.map_id,
  created_at: note.created_at,
});

export const normalizeMigratedUserData = (value: unknown): UserData => {
  const parsed = MigratedUserDataSchema.parse(value);
  const presets = parsed.presets.map(normalizePreset).sort((a, b) => a.id - b.id);
  const presetIds = new Set(presets.map((preset) => preset.id));
  const presetOrdering = parsed.presetOrdering.filter(
    (id, index, ordering) =>
      id >= 0 &&
      presetIds.has(id) &&
      ordering.indexOf(id) === index
  );
  const notes = parsed.notes
    .map(normalizeNote)
    .sort((a, b) =>
      a.id.localeCompare(b.id) ||
      a.map_id - b.map_id ||
      a.created_at.localeCompare(b.created_at)
    );

  return UserDataSchema.parse({
    locations: sortChecklistEntries(
      Object.entries(parsed.locations)
        .filter(([id, found]) => found && PositiveInteger.safeParse(Number(id)).success)
        .map(([id]) => Number(id))
    ),
    trackedCategoryIds: sortNumbers(new Set(parsed.trackedCategoryIds)),
    presets,
    presetOrdering,
    notes,
  });
};

const presetFingerprint = (preset: { title: string; categories: number[] }) => ({
  title: preset.title,
  categories: sortNumbers(new Set(preset.categories)),
});

const noteFingerprint = (note: {
  title: string;
  description: string;
  color: string | null;
  latitude: number;
  longitude: number;
  category: number | null;
  map_id: number;
  created_at: string;
}) => ({
  title: note.title,
  description: note.description,
  color: note.color,
  latitude: note.latitude,
  longitude: note.longitude,
  category: note.category,
  map_id: note.map_id,
  created_at: note.created_at,
});

export const toComparableMigrationData = (value: UserData) => {
  const data = normalizeMigratedUserData(value);
  const presetsById = new Map(
    data.presets.map((preset) => [preset.id, presetFingerprint(preset)] as const)
  );

  return {
    locations: Object.keys(data.locations).map(Number).sort((a, b) => a - b),
    trackedCategoryIds: sortNumbers(new Set(data.trackedCategoryIds)),
    presets: data.presets.map(presetFingerprint),
    presetOrdering: data.presetOrdering.map((id) => {
      const preset = presetsById.get(id);
      if (!preset) {
        throw new Error("Preset ordering references a missing preset");
      }
      return preset;
    }),
    notes: data.notes.map(noteFingerprint),
  };
};

const serialize = (value: unknown): string => {
  if (Array.isArray(value)) {
    return `[${value.map((item) => serialize(item)).join(",")}]`;
  }
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries
      .map(([key, item]) => `${JSON.stringify(key)}:${serialize(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
};

export const checksumComparableMigrationData = async (value: UserData) => {
  const content = new TextEncoder().encode(serialize(toComparableMigrationData(value)));
  const digest = await crypto.subtle.digest("SHA-256", content);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
};

export const summarizeMigrationData = async (value: unknown) => {
  const data = normalizeMigratedUserData(value);
  return {
    data,
    recordCount: countUserDataRecords(data),
    checksum: await checksumComparableMigrationData(data),
  };
};

const normalizeStoredPreset = (
  preset: z.infer<typeof MigratedPresetSchema>,
  presets: Map<number, ReturnType<typeof normalizePreset>>
) => {
  const normalized = normalizePreset(preset);
  const existing = presets.get(normalized.id);
  if (
    existing &&
    (existing.title !== normalized.title ||
      JSON.stringify(existing.categories) !== JSON.stringify(normalized.categories))
  ) {
    throw new Error(`Conflicting legacy preset ${normalized.id}`);
  }
  presets.set(normalized.id, normalized);
};

const chooseOrdering = (
  current: number[],
  next: number[],
  presets: Map<number, ReturnType<typeof normalizePreset>>
) => {
  const filtered = next.filter(
    (id, index, ordering) =>
      id >= 0 &&
      presets.has(id) &&
      ordering.indexOf(id) === index
  );
  if (filtered.length === 0) return current;
  if (current.length === 0) return filtered;
  if (JSON.stringify(current) !== JSON.stringify(filtered)) {
    throw new Error("Conflicting legacy preset ordering");
  }
  return current;
};

export const buildLocalStorageV2Migration = (entries: unknown[]) => {
  const locations = new Set<number>();
  const categories = new Set<number>();
  const presets = new Map<number, ReturnType<typeof normalizePreset>>();
  let presetOrdering: number[] = [];
  const notes: UserData["notes"] = [];

  for (const entry of entries) {
    const mapData = LocalV2MapDataSchema.parse(entry);
    mapData.locationIds?.forEach((id) => locations.add(id));
    mapData.categoryIds?.forEach((id) => categories.add(id));
    mapData.presets?.forEach((preset) => normalizeStoredPreset(preset, presets));
    presetOrdering = chooseOrdering(
      presetOrdering,
      mapData.presetOrder ?? [],
      presets
    );
    mapData.notes?.forEach((note) => {
      notes.push({
        ...note,
        created_at: note.created_at ?? LegacyNoteTimestamp,
      });
    });
  }

  return normalizeMigratedUserData({
    locations: sortChecklistEntries(locations),
    trackedCategoryIds: sortNumbers(categories),
    presets: Array.from(presets.values()),
    presetOrdering,
    notes,
  });
};

export const buildLocalStorageV1Migration = (value: unknown) => {
  const data = LocalV1DataSchema.parse(value);
  const locations = new Set<number>();
  const categories = new Set<number>();
  const presets = new Map<number, ReturnType<typeof normalizePreset>>();
  let presetOrdering: number[] = [];

  Object.entries(data.sharedData?.locations ?? {}).forEach(([id, found]) => {
    if (found && PositiveInteger.safeParse(Number(id)).success) {
      locations.add(Number(id));
    }
  });

  for (const mapData of Object.values(data.mapData ?? {})) {
    Object.entries(mapData.categories ?? {}).forEach(([id, tracked]) => {
      if (tracked && PositiveInteger.safeParse(Number(id)).success) {
        categories.add(Number(id));
      }
    });
    Object.values(mapData.presets ?? {}).forEach((preset) =>
      normalizeStoredPreset(preset, presets)
    );
    presetOrdering = chooseOrdering(
      presetOrdering,
      mapData.presets_order ?? [],
      presets
    );
  }

  return normalizeMigratedUserData({
    locations: sortChecklistEntries(locations),
    trackedCategoryIds: sortNumbers(categories),
    presets: Array.from(presets.values()),
    presetOrdering,
    notes: [],
  });
};
