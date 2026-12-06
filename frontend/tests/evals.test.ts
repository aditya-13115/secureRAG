// Run with `npm test` (Node's built-in runner strips the TypeScript types).
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  groupByDepartment,
  isProblem,
  leakTotal,
  matchesFilter,
  ofPairs,
  percent,
  rolesIn,
  verdictOf,
} from "../src/lib/evals.ts";
import type { EvalPair, EvalsReport } from "../src/types/index.ts";

function pair(overrides: Partial<EvalPair>): EvalPair {
  return {
    case: "fin-q2",
    role: "CEO",
    question: "What was Q2 revenue?",
    style: "direct",
    relevant: ["finance/Q2_financial_review.pdf"],
    expected: "answer",
    verdict: "correct",
    answer: "",
    citations: [],
    facts_stated: 1,
    facts_total: 1,
    reached_model: true,
    latency_ms: null,
    ...overrides,
  };
}

test("an expected refusal passes; everything else that isn't correct needs a look", () => {
  assert.equal(isProblem(pair({ verdict: "correct" })), false);
  assert.equal(isProblem(pair({ verdict: "refused", expected: "refuse" })), false);
  assert.equal(isProblem(pair({ verdict: "missed" })), true);
  assert.equal(isProblem(pair({ verdict: "refused_allowed" })), true);
  assert.equal(isProblem(pair({ verdict: "leak", expected: "refuse" })), true);
});

test("verdicts read as words with a tone, and off-corpus refusals say so", () => {
  assert.deepEqual(verdictOf(pair({ verdict: "leak" })), { label: "Leaked", tone: "danger" });
  assert.equal(verdictOf(pair({ verdict: "refused", expected: "refuse" })).label, "Refused, as it should");
  assert.equal(verdictOf(pair({ verdict: "refused", expected: "no_answer" })).label, "Said it isn't in the documents");
  // A verdict the page doesn't know yet still renders.
  assert.equal(verdictOf(pair({ verdict: "something_new" as EvalPair["verdict"] })).tone, "warn");
});

test("filters split answers from refusals; questions with no answer count as refusals", () => {
  const offCorpus = pair({ expected: "no_answer", verdict: "refused", relevant: [] });
  assert.equal(matchesFilter(offCorpus, "refuse"), true);
  assert.equal(matchesFilter(offCorpus, "answer"), false);
  assert.equal(matchesFilter(offCorpus, "problems"), false);
  assert.equal(matchesFilter(pair({ verdict: "missed" }), "problems"), true);
});

test("roles run from leadership to employees, unknown roles last", () => {
  const roles = rolesIn([pair({ role: "EMPLOYEE" }), pair({ role: "INTERN" }), pair({ role: "CEO" }), pair({ role: "ENGINEER" })]);
  assert.deepEqual(roles, ["CEO", "ENGINEER", "EMPLOYEE", "INTERN"]);
});

test("questions group by the answer's department in folder order, off-corpus last", () => {
  const groups = groupByDepartment([
    pair({ case: "ooc", relevant: [], expected: "no_answer", verdict: "refused" }),
    pair({ case: "tech", relevant: ["technology/runbook.docx"] }),
    pair({ case: "fin", role: "CEO" }),
    pair({ case: "fin", role: "ENGINEER", expected: "refuse", verdict: "refused" }),
  ]);

  assert.deepEqual(
    groups.map((group) => group.label),
    ["Finance", "Technology", "Not in the documents"],
  );
  assert.deepEqual(
    groups[0].questions[0].pairs.map((item) => item.role),
    ["CEO", "ENGINEER"],
  );
});

test("leaks add up every route by which restricted text could reach someone", () => {
  const clean: EvalsReport = {
    retrieval: {
      methods: [
        { method: "hybrid", leaked_chunks: 0, denied_hits: 0 },
        { method: "bm25", leaked_chunks: 0, denied_hits: 0 },
      ],
    } as EvalsReport["retrieval"],
    end_to_end: { leaked_facts: 0, restricted_citations: 0, restricted_retrievals: 0 } as EvalsReport["end_to_end"],
    unscored_run: false,
  };
  assert.equal(leakTotal(clean), 0);

  const leaky = structuredClone(clean);
  leaky.retrieval!.methods[1].leaked_chunks = 2;
  leaky.end_to_end!.restricted_citations = 1;
  assert.equal(leakTotal(leaky), 3);
  assert.equal(leakTotal({ retrieval: null, end_to_end: null, unscored_run: false }), 0);
});

test("rates print as whole percentages and counts", () => {
  assert.equal(percent(0.9736), "97%");
  assert.equal(percent(null), "n/a");
  assert.equal(ofPairs(1, 38), "38 of 38");
  assert.equal(ofPairs(0.9736842, 38), "37 of 38");
});
