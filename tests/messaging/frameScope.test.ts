import assert from "node:assert/strict";
import test from "node:test";

import { resolveFrameScope } from "../../src/contexts/content/frameScope";

class FakeIFrameElement {
  closest(selector: string) {
    return selector === "#sticky-map" ? {} : null;
  }
}

(globalThis as any).HTMLIFrameElement = FakeIFrameElement;

test("allows supported top and mini-map frame scopes only", () => {
  assert.equal(
    resolveFrameScope({
      isTop: true,
      search: "",
      frameElement: null,
    }),
    "top"
  );

  assert.equal(
    resolveFrameScope({
      isTop: false,
      search: "?mini=true",
      frameElement: null,
    }),
    "mini-map"
  );

  assert.equal(
    resolveFrameScope({
      isTop: false,
      search: "",
      frameElement: null,
    }),
    "unsupported"
  );
});

test("allows guide map iframes", () => {
  assert.equal(
    resolveFrameScope({
      isTop: false,
      search: "",
      frameElement: new FakeIFrameElement() as unknown as Element,
    }),
    "guide-frame"
  );
});
