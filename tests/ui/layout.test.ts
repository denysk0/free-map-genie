import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const dataManagerCss = readFileSync(
  new URL("../../src/contexts/dataManager/App.module.scss", import.meta.url),
  "utf8"
);
const popupDataCss = readFileSync(
  new URL(
    "../../src/contexts/popup/store/features/data/Data.module.scss",
    import.meta.url
  ),
  "utf8"
);

test("keeps data manager controls touch sized and inside safe areas", () => {
  assert.match(dataManagerCss, /safe-area-inset-top/);
  assert.match(dataManagerCss, /100dvh/);
  assert.match(dataManagerCss, /min-height: 44px/);
  assert.match(dataManagerCss, /\.action-btn\s*{[^}]*width: auto/s);
  assert.match(dataManagerCss, /\.status\s*{[^}]*min-width:/s);
});

test("allows long popup action labels to wrap", () => {
  assert.match(popupDataCss, /overflow-wrap: anywhere/);
  assert.match(popupDataCss, /min-height: 44px/);
});
