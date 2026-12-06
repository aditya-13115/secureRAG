// Run with `npm test` (Node's built-in runner strips the TypeScript types).
import assert from "node:assert/strict";
import { test } from "node:test";

import { describeErrorBody, describeErrorDetail, isLoginRequired } from "../src/lib/errors.ts";
import { formatBytes, parseApiTimestamp } from "../src/lib/format.ts";

test("422 validation lists become readable text, not [object Object]", () => {
  const body = JSON.stringify({
    detail: [
      {
        type: "value_error",
        loc: ["body"],
        msg: "Value error, ROLE scope requires at least one role.",
      },
      {
        type: "string_too_long",
        loc: ["body", "query"],
        msg: "String should have at most 4000 characters",
      },
    ],
  });

  assert.equal(
    describeErrorBody(422, body),
    "ROLE scope requires at least one role.; query: String should have at most 4000 characters",
  );
});

test("string details are passed through", () => {
  assert.equal(
    describeErrorBody(403, JSON.stringify({ detail: "You do not have permission to manage document policies." })),
    "You do not have permission to manage document policies.",
  );
});

test("non-JSON bodies (proxy HTML pages) fall back to a status message", () => {
  assert.equal(
    describeErrorBody(502, "<html><body>Bad Gateway</body></html>"),
    "The server failed to answer (HTTP 502). Check the backend logs.",
  );
  assert.equal(describeErrorBody(404, ""), "The request was rejected (HTTP 404).");
});

test("unknown detail shapes are ignored", () => {
  assert.equal(describeErrorDetail({ nested: true }), null);
  assert.equal(describeErrorDetail([{ loc: ["body"] }]), null);
  assert.equal(describeErrorDetail("   "), null);
});

test("zone-less API timestamps are read as UTC", () => {
  // SQLite returns naive UTC values; the backend sends them without "Z".
  const parsed = parseApiTimestamp("2026-09-22T05:25:17.700498");
  assert.equal(parsed?.toISOString(), "2026-09-22T05:25:17.700Z");
});

test("timestamps that carry a zone keep it", () => {
  assert.equal(
    parseApiTimestamp("2026-09-22T10:55:17+05:30")?.toISOString(),
    "2026-09-22T05:25:17.000Z",
  );
  assert.equal(
    parseApiTimestamp("2026-09-22T05:25:17Z")?.toISOString(),
    "2026-09-22T05:25:17.000Z",
  );
});

test("invalid timestamps are rejected", () => {
  assert.equal(parseApiTimestamp("not a date"), null);
  assert.equal(parseApiTimestamp(""), null);
});

test("byte sizes", () => {
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2.0 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
});

test("only the server's sign-in reply counts as signed out, not an unknown identity", () => {
  const signIn = JSON.stringify({ detail: "Sign in to continue.", code: "login_required" });

  assert.equal(isLoginRequired(401, signIn), true);
  assert.equal(isLoginRequired(401, JSON.stringify({ detail: "Unknown or inactive user." })), false);
  assert.equal(isLoginRequired(401, JSON.stringify({ detail: "That password isn't right." })), false);
  assert.equal(isLoginRequired(403, signIn), false);
  assert.equal(isLoginRequired(401, "<html>proxy error</html>"), false);
});
