// Plain-language labels for codes the API returns. Unknown codes fall back
// to a readable form of the code instead of disappearing.

import type { AudienceEntry } from "../types";

export function humanize(code: string): string {
  const words = code.toLowerCase().replace(/_/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : code;
}

function lookup(table: Record<string, string>, code: string | null | undefined): string {
  if (!code) return "";
  return table[code] ?? humanize(code);
}

const ROLE_LABEL: Record<string, string> = {
  CEO: "CEO",
  CTO: "CTO",
  COFOUNDER: "Co-founder",
  FINANCE_HEAD: "Finance head",
  HR_HEAD: "HR head",
  ENGINEER: "Engineer",
  MANAGER: "Manager",
  MARKETING: "Marketing",
  EMPLOYEE: "Employee",
};

const DEPARTMENT_LABEL: Record<string, string> = {
  GENERAL: "Company-wide",
  FIN: "Finance",
  HR: "People",
  TECH: "Technology",
  MGT: "Management",
  MKT: "Marketing",
};

const STATUS_LABEL: Record<string, string> = {
  INDEXED: "Searchable",
  PENDING_POLICY: "Needs access",
  READY_FOR_INGESTION: "Queued",
  INDEXING: "Indexing",
  FAILED: "Failed",
  DELETED: "Deleted",
};

const SCOPE_LABEL: Record<string, string> = {
  PUBLIC: "Everyone",
  DEPARTMENT: "Departments",
  ROLE: "Roles",
  USER: "Specific people",
  PENDING: "Not set",
};

const CLASSIFICATION_LABEL: Record<string, string> = {
  PUBLIC: "Public",
  PUBLIC_INTERNAL: "All staff",
  INTERNAL: "Internal",
  CONFIDENTIAL: "Confidential",
  RESTRICTED: "Restricted",
};

// Why a reader is allowed, as returned in `via`.
const VIA_LABEL: Record<string, string> = {
  GLOBAL: "Leadership",
  PUBLIC: "Everyone",
  DEPARTMENT: "Department",
  ROLE: "Role",
  USER: "Named",
};

const ACTION_LABEL: Record<string, string> = {
  REGISTERED: "Registered",
  UPLOADED: "Uploaded",
  POLICY_UPDATED: "Access set",
  REINDEX_REQUESTED: "Re-index requested",
  DELETE_REQUESTED: "Deleted",
  DELETE_FILE_FAILED: "File could not be removed",
  FILE_DELETED: "File removed from disk",
  FILE_UPDATED: "File changed on disk",
  RESTORED_PENDING_POLICY: "Restored, needs access again",
};

export const roleLabel = (code: string) => lookup(ROLE_LABEL, code);
export const departmentLabel = (code: string) => lookup(DEPARTMENT_LABEL, code);
export const statusLabel = (code: string) => lookup(STATUS_LABEL, code);
export const scopeLabel = (code: string) => lookup(SCOPE_LABEL, code);
export const classificationLabel = (code: string) => lookup(CLASSIFICATION_LABEL, code);
export const viaLabel = (code: string) => lookup(VIA_LABEL, code);
export const actionLabel = (code: string) => lookup(ACTION_LABEL, code);

/** Upload folders and the department each one belongs to. */
export const FOLDERS = [
  { id: "public", label: "Company-wide" },
  { id: "finance", label: "Finance" },
  { id: "hr", label: "People" },
  { id: "management", label: "Management" },
  { id: "marketing", label: "Marketing" },
  { id: "technology", label: "Technology" },
] as const;

export type FolderId = (typeof FOLDERS)[number]["id"];

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? "" : "";
  return (first + last).toUpperCase();
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "Q2 Financial Review — page 3" → title and location. */
export function splitCitation(citation: string): { title: string; location: string } {
  const index = citation.lastIndexOf(" — ");
  if (index === -1) return { title: citation, location: "" };
  const location = citation.slice(index + 3).trim();
  return {
    title: citation.slice(0, index).trim(),
    location: location === "document" ? "" : location,
  };
}

// The two fixed refusals the backend returns (app/llm/prompts.py, service.py).
const REFUSALS = [
  "you don't have access to that information.",
  "i couldn't find enough information in the documents you have access to.",
];

export function isRefusal(answer: string): boolean {
  const normalised = answer.trim().replace(/[‘’]/g, "'").toLowerCase();
  return REFUSALS.includes(normalised);
}

/** "Finance, People" / "Engineer" / "Priya Nair and 2 more" for a policy's audience. */
export function audienceLabel(scope: string, audience: AudienceEntry[] | null | undefined): string {
  if (scope === "PUBLIC") return "Everyone";
  if (!audience || audience.length === 0) return scopeLabel(scope);

  const names = audience.map((entry) => {
    if (entry.kind === "department" && entry.code) return departmentLabel(entry.code);
    if (entry.kind === "role" && entry.code) return roleLabel(entry.code);
    return entry.name;
  });

  return names.length <= 3 ? names.join(", ") : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}
