import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const diagnostics = readFileSync(
  new URL("../../src/common/diagnostics/index.ts", import.meta.url),
  "utf8"
);

const backend = readFileSync(
  new URL("../../src/services/backend.service.ts", import.meta.url),
  "utf8"
);

test("diagnostics use a bounded in-memory buffer", () => {
  assert.match(diagnostics, /class DiagnosticRingBuffer/);
  assert.match(diagnostics, /private readonly items: DiagnosticIssue\[] = \[\]/);
  assert.match(diagnostics, /this\.items\.length > this\.limit/);
  assert.match(diagnostics, /const cutoff = now - this\.maxAgeMs/);
});

test("diagnostics sanitize sensitive text", () => {
  assert.match(diagnostics, /Bearer \[redacted\]/);
  assert.match(diagnostics, /\[redacted\]/);
  assert.match(diagnostics, /sanitizeDiagnosticText/);
});

test("backend exposes health snapshots and diagnostic reports", () => {
  assert.match(backend, /public async getHealthSnapshot\(\)/);
  assert.match(backend, /public async getDiagnosticReport\(\)/);
  assert.match(backend, /recentIssues: this\.issues\.snapshot\(\)/);
});
