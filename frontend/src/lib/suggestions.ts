// Starter questions per demo role, written against the sample corpus. Some
// deliberately reach outside a role's access to show a clean refusal.

const QUESTIONS: Record<string, string> = {
  roadmap: "What is on the H2 2026 technology roadmap?",
  sev1: "What counts as a SEV-1 incident?",
  revenue: "What was Q2 revenue against plan?",
  cash: "How much cash did we hold at the end of June?",
  leave: "How far ahead should planned leave be requested?",
  headcount: "What was the Q2 closing headcount?",
  priorities: "What are the Q3 management priorities?",
  okr: "Which Q3 OKRs are at risk?",
  mqls: "How many MQLs did August generate?",
  brand: "How should we describe the Second Brain publicly?",
  townhall: "When is the next company town hall?",
  holidays: "Which company holidays fall in Q4?",
  salary: "What is Aarav Menon's base CTC?",
};

const BY_ROLE: Record<string, string[]> = {
  CEO: ["revenue", "priorities", "roadmap", "mqls"],
  CTO: ["roadmap", "okr", "revenue", "sev1"],
  COFOUNDER: ["priorities", "mqls", "cash", "headcount"],
  FINANCE_HEAD: ["revenue", "cash", "headcount", "roadmap"],
  HR_HEAD: ["leave", "headcount", "salary", "priorities"],
  ENGINEER: ["roadmap", "sev1", "townhall", "revenue"],
  MANAGER: ["priorities", "okr", "townhall", "cash"],
  MARKETING: ["mqls", "brand", "holidays", "salary"],
  EMPLOYEE: ["townhall", "holidays", "salary", "roadmap"],
};

const FALLBACK = ["townhall", "holidays", "roadmap", "sev1"];

export function suggestionsFor(role: string): string[] {
  return (BY_ROLE[role] ?? FALLBACK).map((id) => QUESTIONS[id]).filter(Boolean);
}
