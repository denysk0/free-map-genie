import assert from "node:assert/strict";
import test from "node:test";

import { CssHelper } from "../../src/common/ui/css";

test("resolves relative CSS assets for browser extension schemes", () => {
  const css = [
    "a{background:url('../fonts/icon.woff2')}",
    "b{background:url(/images/logo.svg)}",
    "c{background:url(data:image/png;base64,abc)}",
  ].join("");
  assert.equal(
    CssHelper.resolveUrls(css, "moz-extension://test/assets/page.css"),
    [
      "a{background:url('moz-extension://test/fonts/icon.woff2')}",
      'b{background:url("moz-extension://test/images/logo.svg")}',
      "c{background:url(data:image/png;base64,abc)}",
    ].join("")
  );
});
