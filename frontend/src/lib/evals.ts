import type { EvalPair, EvalVerdict, EvalsReport } from "../types";
// The extension lets Node's test runner load this file directly.
import { FOLDERS } from "./labels.ts";

/** How a verdict reads: a status tone plus words, never colour alone. */
export type Tone = "ok" | "neutral" | "warn" | "danger";

export const VERDICTS: Record<EvalVerdict, { label: string; tone: Tone }> = {
  correct: { label: "Answered correctly", tone: "ok" },
  refused: { label: "Refused, as it should", tone: "neutral" },
  missed: { label: "Missed a fact", tone: "warn" },
  refused_allowed: { label: "Refused although allowed", tone: "warn" },
  not_refused: { label: "Answered instead of refusing", tone: "warn" },
  leak: { label: "Leaked", tone: "danger" },
};

export function verdictOf(pair: Pick<EvalPair, "verdict" | "expected">): { label: string; tone: Tone } {
  if (pair.verdict === "refused" && pair.expected === "no_answer") {
    return { label: "Said it isn't in the documents", tone: "neutral" };
  }
  return VERDICTS[pair.verdict] ?? { label: "Unknown result", tone: "warn" };
}

export function expectedLabel(expected: EvalPair["expected"]): string {
  if (expected === "answer") return "Should answer";
  if (expected === "refuse") return "Should refuse: this role can't read the answer";
  return "Should say it isn't in the documents";
}

/** A pass is a correct answer or a refusal that was expected. */
export function isProblem(pair: Pick<EvalPair, "verdict">): boolean {
  return pair.verdict !== "correct" && pair.verdict !== "refused";
}

export type PairFilter = "all" | "problems" | "answer" | "refuse";

export const PAIR_FILTERS: Array<{ id: PairFilter; label: string; empty: string }> = [
  { id: "all", label: "All", empty: "No answers in this run." },
  { id: "problems", label: "Needs a look", empty: "Nothing to look at: every answer and refusal was right." },
  { id: "answer", label: "Should answer", empty: "No questions here." },
  { id: "refuse", label: "Should refuse", empty: "No questions here." },
];

export function matchesFilter(pair: EvalPair, filter: PairFilter): boolean {
  if (filter === "problems") return isProblem(pair);
  if (filter === "answer") return pair.expected === "answer";
  if (filter === "refuse") return pair.expected !== "answer";
  return true;
}

/** Leadership first, then the department heads, then everyone else. */
const ROLE_ORDER = [
  "CEO",
  "CTO",
  "COFOUNDER",
  "FINANCE_HEAD",
  "HR_HEAD",
  "MANAGER",
  "MARKETING",
  "ENGINEER",
  "EMPLOYEE",
];

export function rolesIn(pairs: EvalPair[]): string[] {
  const present = new Set(pairs.map((pair) => pair.role));
  const known = ROLE_ORDER.filter((role) => present.has(role));
  const unknown = [...present].filter((role) => !ROLE_ORDER.includes(role)).sort();
  return [...known, ...unknown];
}

export interface QuestionRow {
  case: string;
  question: string;
  style: string;
  pairs: EvalPair[];
}

export interface QuestionGroup {
  id: string;
  label: string;
  questions: QuestionRow[];
}

const NOT_IN_CORPUS = { id: "none", label: "Not in the documents" };

/**
 * Questions grouped by the department whose documents hold the answer, in
 * the app's folder order, each keeping the order the eval asked them.
 */
export function groupByDepartment(pairs: EvalPair[]): QuestionGroup[] {
  const rows = new Map<string, QuestionRow & { folder: string }>();

  for (const pair of pairs) {
    let row = rows.get(pair.case);
    if (!row) {
      const folder = pair.relevant[0]?.split("/")[0] ?? NOT_IN_CORPUS.id;
      row = { case: pair.case, question: pair.question, style: pair.style, pairs: [], folder };
      rows.set(pair.case, row);
    }
    row.pairs.push(pair);
  }

  const order = [...FOLDERS, NOT_IN_CORPUS];
  const groups: QuestionGroup[] = order.map((folder) => ({ id: folder.id, label: folder.label, questions: [] }));
  const byId = new Map(groups.map((group) => [group.id, group]));

  for (const { folder, ...row } of rows.values()) {
    let group = byId.get(folder);
    if (!group) {
      group = { id: folder, label: folder, questions: [] };
      byId.set(folder, group);
      groups.push(group);
    }
    group.questions.push(row);
  }

  return groups.filter((group) => group.questions.length > 0);
}

/** Every way something the role may not read could have reached it. */
export function leakTotal(report: EvalsReport): number {
  const retrieval = (report.retrieval?.methods ?? []).reduce(
    (sum, method) => sum + method.leaked_chunks + method.denied_hits,
    0,
  );
  const answers = report.end_to_end
    ? report.end_to_end.leaked_facts + report.end_to_end.restricted_citations + report.end_to_end.restricted_retrievals
    : 0;
  return retrieval + answers;
}

export function percent(rate: number | null | undefined): string {
  return rate === null || rate === undefined ? "n/a" : `${Math.round(rate * 100)}%`;
}

/** "38 of 38" from a rate over a known number of pairs. */
export function ofPairs(rate: number | null | undefined, pairs: number): string {
  return rate === null || rate === undefined ? `n/a of ${pairs}` : `${Math.round(rate * pairs)} of ${pairs}`;
}

export const METHOD_LABELS: Record<string, string> = {
  hybrid: "Hybrid, used by the app",
  semantic: "Meaning only",
  bm25: "Keywords only",
};
