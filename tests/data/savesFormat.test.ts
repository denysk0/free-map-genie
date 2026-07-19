import assert from "node:assert/strict";
import test from "node:test";

import { createEmptyUserData } from "../../src/common/storage/format";
import { SaveHelper } from "../../src/common/storage/saves";
import { SerializedFile } from "../../src/common/storage/saves/file";
import { SaveWriter } from "../../src/common/storage/saves/writer";

test("formats exported saves with numeric locations and preserved game data", () => {
  const helper = new SaveHelper();
  const game = createEmptyUserData();
  game.locations = { 2: true, 9: true, 14: true };
  game.trackedCategoryIds = [4, 8];
  game.presets = [{ id: 5, title: "Route", categories: [7] }];
  game.presetOrdering = [5, -1];
  game.notes = [
    {
      id: "note-1",
      title: "Watch",
      description: "Entrance",
      color: "blue",
      latitude: 1,
      longitude: 2,
      category: null,
      user_id: 7,
      map_id: 3,
      created_at: "2026-07-19T08:00:00.000Z",
    },
  ];

  const file = helper.write(7, { 3: game });
  const exported = JSON.parse(file.content);

  assert.equal(exported.version, 3);
  assert.equal(exported.userId, 7);
  assert.match(exported.createdAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual(exported.games["3"].locations, [2, 9, 14]);
  assert.deepEqual(exported.games["3"].trackedCategoryIds, [4, 8]);
  assert.deepEqual(exported.games["3"].presets, game.presets);
  assert.deepEqual(exported.games["3"].presetOrdering, [5, -1]);
  assert.deepEqual(exported.games["3"].notes, game.notes);
});

test("reports malformed version 3 saves without importing partial data", () => {
  const helper = new SaveHelper();
  const file = new SerializedFile(
    "invalid-v3.json",
    JSON.stringify({
      version: 3,
      userId: 7,
      createdAt: "2026-07-19T08:00:00.000Z",
      games: {
        3: {
          locations: { 2: true },
          trackedCategoryIds: [],
          presets: [],
          presetOrdering: [],
          notes: [],
        },
      },
    })
  );

  const result = helper.read([file]);

  assert.equal(result.saves.length, 1);
  assert.deepEqual(result.saves[0], {
    filenames: ["invalid-v3.json"],
    version: 3,
    userId: null,
    games: {},
  });
  assert.equal(result.errors["invalid-v3.json"].length > 0, true);
});

test("falls back to download when sharing fails unexpectedly", async () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(
    globalThis,
    "navigator"
  );
  const originalDocument = Object.getOwnPropertyDescriptor(
    globalThis,
    "document"
  );
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalLogger = Object.getOwnPropertyDescriptor(globalThis, "logger");
  const originalUrl = {
    createObjectURL: URL.createObjectURL,
    revokeObjectURL: URL.revokeObjectURL,
  };

  const events: string[] = [];
  Object.defineProperty(globalThis, "logger", {
    configurable: true,
    value: {
      debug: () => events.push("debug"),
    },
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      canShare: () => true,
      share: () => Promise.reject(new Error("share failed")),
    },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      body: {
        appendChild: () => events.push("append"),
      },
      createElement: () => ({
        click: () => events.push("click"),
        remove: () => events.push("remove"),
      }),
    },
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      setTimeout: (callback: () => void) => {
        callback();
        return 1;
      },
    },
  });
  URL.createObjectURL = () => {
    events.push("create-url");
    return "blob:test";
  };
  URL.revokeObjectURL = () => {
    events.push("revoke-url");
  };

  try {
    const result = await new SaveWriter().download(
      new SerializedFile("export.json", "{}")
    );

    assert.equal(result, "download");
    assert.deepEqual(events, [
      "debug",
      "create-url",
      "append",
      "click",
      "remove",
      "revoke-url",
    ]);
  } finally {
    if (originalNavigator) {
      Object.defineProperty(globalThis, "navigator", originalNavigator);
    } else {
      Reflect.deleteProperty(globalThis, "navigator");
    }
    if (originalDocument) {
      Object.defineProperty(globalThis, "document", originalDocument);
    } else {
      Reflect.deleteProperty(globalThis, "document");
    }
    if (originalWindow) {
      Object.defineProperty(globalThis, "window", originalWindow);
    } else {
      Reflect.deleteProperty(globalThis, "window");
    }
    if (originalLogger) {
      Object.defineProperty(globalThis, "logger", originalLogger);
    } else {
      Reflect.deleteProperty(globalThis, "logger");
    }
    URL.createObjectURL = originalUrl.createObjectURL;
    URL.revokeObjectURL = originalUrl.revokeObjectURL;
  }
});
