import assert from "node:assert/strict";
import test from "node:test";

import {
  isSafeOpenRetryError,
  normalizeStorageError,
  StorageOperationError,
} from "../../src/common/storage/databases/dexie/errors";

test("describes quota failures", () => {
  const source = new Error("quota");
  source.name = "QuotaExceededError";
  const error = normalizeStorageError(source, "saving data");

  assert.ok(error instanceof StorageOperationError);
  assert.equal(error.code, "quota");
  assert.match(error.message, /storage is full/i);
});

test("describes transaction aborts", () => {
  const source = new Error("abort");
  source.name = "AbortError";
  const error = normalizeStorageError(source, "importing data");

  assert.ok(error instanceof StorageOperationError);
  assert.equal(error.code, "aborted");
  assert.match(error.message, /No partial transaction was saved/);
});

test("keeps application errors unchanged", () => {
  const source = new Error("Invalid backup");
  assert.equal(normalizeStorageError(source, "restoring data"), source);
});

test("retries only safe open failures", () => {
  const closed = new Error("closed");
  closed.name = "DatabaseClosedError";
  const quota = new Error("quota");
  quota.name = "QuotaExceededError";

  assert.equal(isSafeOpenRetryError(closed), true);
  assert.equal(isSafeOpenRetryError(quota), false);
});
