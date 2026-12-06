import type { AccessScope, Classification, DocumentDetail } from "../types";

/** An access policy being edited. `scope` is null until the admin chooses one. */
export interface PolicyDraft {
  scope: AccessScope | null;
  departmentIds: number[];
  roleIds: number[];
  userIds: number[];
  classification: Classification;
}

export interface PolicyPayload {
  classification: Classification;
  access_scope: AccessScope;
  department_ids: number[];
  role_ids: number[];
  user_ids: number[];
}

export const SCOPES: AccessScope[] = ["PUBLIC", "DEPARTMENT", "ROLE", "USER"];

export const CLASSIFICATIONS: Classification[] = [
  "PUBLIC",
  "PUBLIC_INTERNAL",
  "INTERNAL",
  "CONFIDENTIAL",
  "RESTRICTED",
];

export const EMPTY_DRAFT: PolicyDraft = {
  scope: null,
  departmentIds: [],
  roleIds: [],
  userIds: [],
  classification: "INTERNAL",
};

function isClassification(value: string): value is Classification {
  return (CLASSIFICATIONS as string[]).includes(value);
}

/** The saved policy of a document as a draft. Pending documents start with nothing chosen. */
export function draftFromDetail(detail: DocumentDetail): PolicyDraft {
  const scope = (SCOPES as string[]).includes(detail.access_scope)
    ? (detail.access_scope as AccessScope)
    : null;

  return {
    scope,
    departmentIds: detail.acl.departments.map((item) => item.id),
    roleIds: detail.acl.roles.map((item) => item.id),
    userIds: detail.acl.users.map((item) => item.id),
    classification: isClassification(detail.classification) ? detail.classification : "INTERNAL",
  };
}

/** What still blocks saving, in words, or null when the draft is complete. */
export function policyProblem(draft: PolicyDraft): string | null {
  if (!draft.scope) return "Choose who can read it.";
  if (draft.scope === "DEPARTMENT" && draft.departmentIds.length === 0) return "Pick at least one department.";
  if (draft.scope === "ROLE" && draft.roleIds.length === 0) return "Pick at least one role.";
  if (draft.scope === "USER" && draft.userIds.length === 0) return "Pick at least one person.";
  return null;
}

/** Request body for a complete draft; only the list that matches the scope is sent. */
export function toPayload(draft: PolicyDraft): PolicyPayload | null {
  if (policyProblem(draft) || !draft.scope) return null;

  return {
    classification: draft.classification,
    access_scope: draft.scope,
    department_ids: draft.scope === "DEPARTMENT" ? [...draft.departmentIds].sort((a, b) => a - b) : [],
    role_ids: draft.scope === "ROLE" ? [...draft.roleIds].sort((a, b) => a - b) : [],
    user_ids: draft.scope === "USER" ? [...draft.userIds].sort((a, b) => a - b) : [],
  };
}

/** True when two drafts would save the same policy. */
export function samePolicy(a: PolicyDraft, b: PolicyDraft): boolean {
  return JSON.stringify(toPayload(a)) === JSON.stringify(toPayload(b)) && a.scope === b.scope;
}

export function toggleId(list: number[], id: number): number[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

// Mirrors app/api/documents.py (MAX_UPLOAD_BYTES) and SUPPORTED_EXTENSIONS.
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
export const UPLOAD_EXTENSIONS = [".pdf", ".docx", ".xlsx", ".csv", ".txt", ".md"];

/** Why a file can't be uploaded, or null when it can. */
export function uploadProblem(file: { name: string; size: number }): string | null {
  const dot = file.name.lastIndexOf(".");
  const extension = dot === -1 ? "" : file.name.slice(dot).toLowerCase();
  if (!UPLOAD_EXTENSIONS.includes(extension)) {
    return `This file type can't be indexed. Use PDF, Word, Excel, CSV, Markdown or text.`;
  }
  if (file.size === 0) return "This file is empty.";
  if (file.size > MAX_UPLOAD_BYTES) return "Files can be at most 50 MB.";
  return null;
}
