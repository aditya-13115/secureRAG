// Run with `npm test` (Node's built-in runner strips the TypeScript types).
import assert from "node:assert/strict";
import { test } from "node:test";

import { formatAgo, formatDay } from "../src/lib/format.ts";
import { humanize, initials, isRefusal, splitCitation, statusLabel } from "../src/lib/labels.ts";
import {
  EMPTY_DRAFT,
  MAX_UPLOAD_BYTES,
  draftFromDetail,
  policyProblem,
  samePolicy,
  toPayload,
  toggleId,
  uploadProblem,
} from "../src/lib/policy.ts";

test("a new draft starts with nobody chosen and can't be saved", () => {
  assert.equal(EMPTY_DRAFT.scope, null);
  assert.equal(policyProblem(EMPTY_DRAFT), "Choose who can read it.");
  assert.equal(toPayload(EMPTY_DRAFT), null);
});

test("a scope needs at least one pick", () => {
  assert.equal(policyProblem({ ...EMPTY_DRAFT, scope: "DEPARTMENT" }), "Pick at least one department.");
  assert.equal(policyProblem({ ...EMPTY_DRAFT, scope: "ROLE" }), "Pick at least one role.");
  assert.equal(policyProblem({ ...EMPTY_DRAFT, scope: "USER" }), "Pick at least one person.");
  assert.equal(policyProblem({ ...EMPTY_DRAFT, scope: "PUBLIC" }), null);
});

test("the payload sends only the list that matches the scope", () => {
  // Picks left over from another scope would fail the API's validation.
  const draft = {
    scope: "DEPARTMENT" as const,
    departmentIds: [3, 1],
    roleIds: [7],
    userIds: [9],
    classification: "CONFIDENTIAL" as const,
  };

  assert.deepEqual(toPayload(draft), {
    classification: "CONFIDENTIAL",
    access_scope: "DEPARTMENT",
    department_ids: [1, 3],
    role_ids: [],
    user_ids: [],
  });
  assert.deepEqual(toPayload({ ...draft, scope: "PUBLIC" })?.department_ids, []);
});

test("drafts compare by what would be saved", () => {
  const a = { ...EMPTY_DRAFT, scope: "ROLE" as const, roleIds: [2, 1] };
  const b = { ...EMPTY_DRAFT, scope: "ROLE" as const, roleIds: [1, 2], departmentIds: [5] };
  assert.equal(samePolicy(a, b), true);
  assert.equal(samePolicy(a, { ...a, classification: "RESTRICTED" }), false);
  assert.equal(samePolicy(a, { ...a, scope: "PUBLIC" }), false);
});

test("a pending document's saved policy has no scope chosen", () => {
  const detail = {
    access_scope: "PENDING",
    classification: "INTERNAL",
    acl: { departments: [], roles: [], users: [] },
  };
  // Only the fields draftFromDetail reads.
  const draft = draftFromDetail(detail as unknown as Parameters<typeof draftFromDetail>[0]);
  assert.equal(draft.scope, null);
  assert.equal(draft.classification, "INTERNAL");
});

test("toggleId adds and removes", () => {
  assert.deepEqual(toggleId([1, 2], 3), [1, 2, 3]);
  assert.deepEqual(toggleId([1, 2], 1), [2]);
});

test("uploads are checked for type, emptiness and size", () => {
  assert.equal(uploadProblem({ name: "Report.PDF", size: 10 }), null);
  assert.equal(uploadProblem({ name: "notes.md", size: MAX_UPLOAD_BYTES }), null);
  assert.match(uploadProblem({ name: "photo.png", size: 10 }) ?? "", /can't be indexed/);
  assert.match(uploadProblem({ name: "README", size: 10 }) ?? "", /can't be indexed/);
  assert.equal(uploadProblem({ name: "empty.txt", size: 0 }), "This file is empty.");
  assert.equal(uploadProblem({ name: "big.csv", size: MAX_UPLOAD_BYTES + 1 }), "Files can be at most 50 MB.");
});

test("citations split into title and location", () => {
  assert.deepEqual(splitCitation("Q2 Financial Review — page 3"), { title: "Q2 Financial Review", location: "page 3" });
  assert.deepEqual(splitCitation("Budget — sheet: Campaigns · rows 1-6"), {
    title: "Budget",
    location: "sheet: Campaigns · rows 1-6",
  });
  // "document" means no finer location.
  assert.deepEqual(splitCitation("Handbook — document"), { title: "Handbook", location: "" });
  // Titles may contain the separator; the last one splits.
  assert.deepEqual(splitCitation("Plan — Draft — lines 9-14"), { title: "Plan — Draft", location: "lines 9-14" });
  assert.deepEqual(splitCitation("No location"), { title: "No location", location: "" });
});

test("the backend's two refusals are recognised, with curly apostrophes too", () => {
  assert.equal(isRefusal("You don't have access to that information."), true);
  assert.equal(isRefusal("  You don’t have access to that information. "), true);
  assert.equal(isRefusal("I couldn't find enough information in the documents you have access to."), true);
  assert.equal(isRefusal("You don't have access to that information. But here is a summary."), false);
});

test("unknown codes still read as words", () => {
  assert.equal(statusLabel("PENDING_POLICY"), "Needs access");
  assert.equal(statusLabel("SOMETHING_NEW"), "Something new");
  assert.equal(humanize(""), "");
  assert.equal(initials("Arjun Malhotra"), "AM");
  assert.equal(initials("  Riya  "), "R");
  assert.equal(initials(""), "?");
});

test("relative times use UTC for zone-less API timestamps", () => {
  const now = new Date("2026-12-06T12:00:00Z");
  assert.equal(formatAgo("2026-12-06T11:59:30", now), "just now");
  assert.equal(formatAgo("2026-12-06T11:54:59.500000", now), "5 min ago");
  assert.equal(formatAgo("2026-12-06T09:00:00Z", now), "3 h ago");
  assert.equal(formatAgo(null, now), "—");
  assert.equal(formatDay("not a date", now), "not a date");
});
