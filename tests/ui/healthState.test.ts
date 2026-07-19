import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const popupAppSlice = readFileSync(
  new URL(
    "../../src/contexts/popup/store/features/app/appSlice.ts",
    import.meta.url
  ),
  "utf8"
);

const popupDataSlice = readFileSync(
  new URL(
    "../../src/contexts/popup/store/features/data/dataSlice.ts",
    import.meta.url
  ),
  "utf8"
);

const dataManagerAppSlice = readFileSync(
  new URL(
    "../../src/contexts/dataManager/store/features/app/appSlice.ts",
    import.meta.url
  ),
  "utf8"
);
const pageBootstrap = readFileSync(
  new URL("../../src/contexts/page/index.ts", import.meta.url),
  "utf8"
);
const contentBootstrap = readFileSync(
  new URL("../../src/contexts/content/index.ts", import.meta.url),
  "utf8"
);

test("popup health uses a snapshot instead of a connected boolean", () => {
  assert.match(popupAppSlice, /health: createEmptyHealthSnapshot\(\)/);
  assert.match(popupAppSlice, /services\.page\.getHealthSnapshot\(\)/);
  assert.match(popupAppSlice, /services\.backend\.getHealthSnapshot\(\)/);
});

test("popup data mutations reject with structured failures", () => {
  assert.match(popupDataSlice, /rejectWithValue/);
  assert.match(
    popupDataSlice,
    /createAsyncFailure\(e, "Failed to restore latest backup"\)/
  );
  assert.match(
    popupDataSlice,
    /return await readDataStatus\(services\);/
  );
});

test("data manager supports exporting diagnostics", () => {
  assert.match(dataManagerAppSlice, /exportDiagnosticReportAsync/);
  assert.match(dataManagerAppSlice, /new SerializedFile/);
  assert.match(dataManagerAppSlice, /Failed to export diagnostics/);
});

test("page provider is available before authenticated startup work", () => {
  const provideAt = pageBootstrap.indexOf("pageService.provide(pageState)");
  const authCaptureAt = pageBootstrap.indexOf("installAuthSessionCapture(backend)");
  const pageStartAt = pageBootstrap.indexOf("await pageScript.start()");
  assert.ok(provideAt > 0);
  assert.ok(provideAt < authCaptureAt);
  assert.ok(provideAt < pageStartAt);
  assert.match(pageBootstrap, /await backend\.updateUser\(gameId\)/);
  assert.match(pageBootstrap, /await backend\.ensureActiveProfile\(\)/);
});

test("content startup arms its timeout before page injection", () => {
  const armAt = contentBootstrap.lastIndexOf("armStatusTimeout();");
  const injectAt = contentBootstrap.indexOf('await injectScript("/page.js"');
  assert.ok(armAt > 0);
  assert.ok(armAt < injectAt);
  assert.match(pageBootstrap, /publishStatus\("injected"\)/);
});
