import assert from "node:assert/strict";
import test from "node:test";

import { SaveHelper } from "../../src/common/storage/saves";
import { SerializedFile } from "../../src/common/storage/saves/file";
import { createEmptyUserData } from "../../src/common/storage/format";
import { SaveWriter } from "../../src/common/storage/saves/writer";

test("writes portable filenames and reads the exported data", () => {
  const helper = new SaveHelper();
  const file = helper.write(7, { 3: createEmptyUserData() });

  assert.equal(file.filename.includes(":"), false);
  const result = helper.read([file]);
  assert.equal(result.saves.length, 1);
  assert.deepEqual(result.saves[0].games[3], createEmptyUserData());
  assert.deepEqual(result.errors, {});
});

test("reports unsupported future save versions", () => {
  const helper = new SaveHelper();
  const file = new SerializedFile(
    "future.json",
    JSON.stringify({ version: 999, userId: 7, games: {} })
  );

  const result = helper.read([file]);
  assert.equal(result.saves.length, 1);
  assert.equal(result.saves[0].version, 999);
  assert.match(String(result.errors["future.json"][0]), /Unsupported/);
});

test("starts the Share API before yielding", async () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(
    globalThis,
    "navigator"
  );
  let shared = false;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      canShare: () => true,
      share: () => {
        shared = true;
        return Promise.resolve();
      },
    },
  });

  try {
    const download = new SaveWriter().download(
      new SerializedFile("export.json", "{}")
    );
    assert.equal(shared, true);
    assert.equal(await download, "share");
  } finally {
    if (originalNavigator) {
      Object.defineProperty(globalThis, "navigator", originalNavigator);
    } else {
      Reflect.deleteProperty(globalThis, "navigator");
    }
  }
});

test("does not download after the Share sheet is cancelled", async () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(
    globalThis,
    "navigator"
  );
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      canShare: () => true,
      share: () => Promise.reject(new DOMException("cancelled", "AbortError")),
    },
  });

  try {
    const result = await new SaveWriter().download(
      new SerializedFile("export.json", "{}")
    );
    assert.equal(result, "cancelled");
  } finally {
    if (originalNavigator) {
      Object.defineProperty(globalThis, "navigator", originalNavigator);
    } else {
      Reflect.deleteProperty(globalThis, "navigator");
    }
  }
});
