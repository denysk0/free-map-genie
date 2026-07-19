import assert from "node:assert/strict";
import test from "node:test";

import {
  createPortMessageEnvelope,
  createPortSessionEnvelope,
  isPortMessageEnvelope,
  isPortSessionEnvelope,
} from "../../src/common/messaging/core/portProtocol";

const sessionId = "1234567890abcdef";
const otherSessionId = "fedcba0987654321";
const tabSessionId = "abcdef1234567890";
const message = {
  id: "request-id",
  type: "invoke" as const,
  sender: "user" as const,
  path: ["ping"],
  namespace: "TestService",
  timeStamp: Date.now(),
  args: [],
};

test("validates session handshakes", () => {
  assert.equal(
    isPortSessionEnvelope(createPortSessionEnvelope(sessionId)),
    true
  );
  assert.equal(
    isPortSessionEnvelope(createPortSessionEnvelope("short")),
    false
  );
});

test("accepts only the current port session", () => {
  const envelope = createPortMessageEnvelope(sessionId, message);
  assert.equal(isPortMessageEnvelope(envelope, sessionId), true);
  assert.equal(isPortMessageEnvelope(envelope, otherSessionId), false);
});

test("accepts only the current tab session", () => {
  const envelope = createPortMessageEnvelope(
    sessionId,
    message,
    tabSessionId
  );
  assert.equal(
    isPortMessageEnvelope(envelope, sessionId, tabSessionId),
    true
  );
  assert.equal(isPortMessageEnvelope(envelope, sessionId), false);
  assert.equal(
    isPortMessageEnvelope(envelope, sessionId, otherSessionId),
    false
  );
});

test("rejects unwrapped and malformed port messages", () => {
  assert.equal(isPortMessageEnvelope(message, sessionId), false);
  assert.equal(
    isPortMessageEnvelope(
      { ...createPortMessageEnvelope(sessionId, message), version: 2 },
      sessionId
    ),
    false
  );
  assert.equal(
    isPortMessageEnvelope(
      createPortMessageEnvelope(sessionId, message, tabSessionId),
      sessionId
    ),
    false
  );
});

test("rejects malformed session envelopes", () => {
  assert.equal(
    isPortSessionEnvelope({
      channel: "fmg-port",
      version: 1,
      type: "session",
      sessionId,
      tabSessionId: "short",
    }),
    false
  );
  assert.equal(
    isPortSessionEnvelope({
      channel: "fmg-port",
      version: 1,
      type: "message",
      sessionId,
    }),
    false
  );
});
