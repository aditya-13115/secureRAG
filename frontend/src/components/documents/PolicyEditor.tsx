import { classificationLabel, departmentLabel, roleLabel, scopeLabel } from "../../lib/labels";
import { CLASSIFICATIONS, SCOPES, toggleId, type PolicyDraft } from "../../lib/policy";
import type { PolicyOptions } from "../../types";
import { Tip } from "../Tip";

interface PolicyEditorProps {
  draft: PolicyDraft;
  options: PolicyOptions;
  disabled?: boolean;
  problem: string | null;
  showProblem: boolean;
  /** Receives an updater, so quick successive clicks never undo each other. */
  onChange: (update: (draft: PolicyDraft) => PolicyDraft) => void;
}

const SCOPE_HELP: Record<string, string> = {
  PUBLIC: "Every active person can search it.",
  DEPARTMENT: "People in the departments you pick.",
  ROLE: "People with the roles you pick.",
  USER: "Only the people you pick.",
};

/**
 * Who can read a document, and its label. Leadership roles and people are
 * left out of the pickers because they can already read everything (unless
 * a saved policy names them, so nothing is dropped silently).
 */
export function PolicyEditor({ draft, options, disabled = false, problem, showProblem, onChange }: PolicyEditorProps) {
  const globalRoles = new Set(options.roles.filter((role) => role.is_global_access).map((role) => role.code));
  const roles = options.roles.filter((role) => !role.is_global_access || draft.roleIds.includes(role.id));
  const people = options.users.filter((user) => !globalRoles.has(user.role) || draft.userIds.includes(user.id));
  // Company-wide first, then by the name shown (the API sorts by its own names).
  const departments = options.departments
    .map((department) => ({ ...department, label: departmentLabel(department.code) || department.name }))
    .sort((a, b) => Number(b.code === "GENERAL") - Number(a.code === "GENERAL") || a.label.localeCompare(b.label));

  const set = (patch: (current: PolicyDraft) => Partial<PolicyDraft>) =>
    onChange((current) => ({ ...current, ...patch(current) }));

  return (
    <>
      <fieldset className="sr-field" disabled={disabled}>
        <legend className="sr-label">Who can read it</legend>
        <div className="sr-seg" role="radiogroup" aria-label="Who can read it">
          {SCOPES.map((scope) => (
            <button
              key={scope}
              type="button"
              role="radio"
              aria-checked={draft.scope === scope}
              onClick={() => set(() => ({ scope }))}
            >
              {scopeLabel(scope)}
            </button>
          ))}
        </div>

        {draft.scope ? <span className="sr-help">{SCOPE_HELP[draft.scope]}</span> : null}

        {draft.scope === "DEPARTMENT" ? (
          <div className="sr-chips" role="group" aria-label="Departments">
            {departments.map((department) => (
              <button
                key={department.id}
                type="button"
                className="sr-chip"
                aria-pressed={draft.departmentIds.includes(department.id)}
                onClick={() => set((current) => ({ departmentIds: toggleId(current.departmentIds, department.id) }))}
              >
                {department.label}
              </button>
            ))}
          </div>
        ) : null}

        {draft.scope === "ROLE" ? (
          <div className="sr-chips" role="group" aria-label="Roles">
            {roles.map((role) => (
              <button
                key={role.id}
                type="button"
                className="sr-chip"
                aria-pressed={draft.roleIds.includes(role.id)}
                onClick={() => set((current) => ({ roleIds: toggleId(current.roleIds, role.id) }))}
              >
                {roleLabel(role.code)}
              </button>
            ))}
          </div>
        ) : null}

        {draft.scope === "USER" ? (
          <div className="sr-chips" role="group" aria-label="People">
            {people.map((user) => (
              <button
                key={user.id}
                type="button"
                className="sr-chip"
                aria-pressed={draft.userIds.includes(user.id)}
                title={`${roleLabel(user.role)}, ${departmentLabel(user.department)}`}
                onClick={() => set((current) => ({ userIds: toggleId(current.userIds, user.id) }))}
              >
                {user.name}
              </button>
            ))}
          </div>
        ) : null}

        {problem && showProblem && !disabled ? <span className="sr-warn-text">{problem}</span> : null}
      </fieldset>

      <fieldset className="sr-field" disabled={disabled}>
        <legend className="sr-label sr-label-row">
          Label
          <Tip label="About labels">
            Shown with the document so readers know how carefully to handle it. Who can read it is decided above,
            not by the label.
          </Tip>
        </legend>
        <div className="sr-seg" role="radiogroup" aria-label="Label">
          {CLASSIFICATIONS.map((classification) => (
            <button
              key={classification}
              type="button"
              role="radio"
              aria-checked={draft.classification === classification}
              onClick={() => set(() => ({ classification }))}
            >
              {classificationLabel(classification)}
            </button>
          ))}
        </div>
      </fieldset>
    </>
  );
}
