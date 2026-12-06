import { actionLabel, classificationLabel, departmentLabel, roleLabel, scopeLabel } from "../../lib/labels";
import type { DocumentDetail, PolicyOptions } from "../../types";

type AuditLog = DocumentDetail["audit_logs"][number];

function ids(value: unknown): number[] {
  return Array.isArray(value) ? value.filter((item): item is number => typeof item === "number") : [];
}

function names(list: number[], lookup: Map<number, string>): string {
  const found = list.map((id) => lookup.get(id)).filter(Boolean);
  return found.length > 0 ? found.join(", ") : "";
}

/** One history line in plain words, e.g. "Access set to Finance, People (Internal)". */
export function describeAudit(log: AuditLog, options: PolicyOptions | null): string {
  if (log.action !== "POLICY_UPDATED") return actionLabel(log.action);

  const next = log.details?.new as Record<string, unknown> | undefined;
  if (!next || typeof next.access_scope !== "string") return actionLabel(log.action);

  const scope = next.access_scope;
  let audience = scopeLabel(scope);

  if (options) {
    if (scope === "DEPARTMENT") {
      audience =
        names(
          ids(next.department_ids),
          new Map(options.departments.map((item) => [item.id, departmentLabel(item.code) || item.name])),
        ) || audience;
    } else if (scope === "ROLE") {
      audience = names(ids(next.role_ids), new Map(options.roles.map((item) => [item.id, roleLabel(item.code)]))) || audience;
    } else if (scope === "USER") {
      audience = names(ids(next.user_ids), new Map(options.users.map((item) => [item.id, item.name]))) || audience;
    }
  }

  const label = typeof next.classification === "string" ? ` (${classificationLabel(next.classification)})` : "";
  return `Access set to ${audience}${label}`;
}
