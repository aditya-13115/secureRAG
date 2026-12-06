import { Lock } from "lucide-react";
import type { CSSProperties } from "react";

import { departmentLabel, plural, roleLabel, statusLabel } from "../../lib/labels";
import type { AccessSummary, DemoUser } from "../../types";
import { Tip } from "../Tip";

interface ClearanceRailProps {
  user: DemoUser;
  summary: AccessSummary | null;
  error: string | null;
  citedIds: Set<number>;
  open: boolean;
}

function spineState(status: string) {
  if (status === "INDEXED") return "ready";
  if (status === "FAILED") return "failed";
  return "indexing";
}

/**
 * A shelf per department: each spine is a document this identity can
 * search. Departments with nothing readable show a locked bar. Documents
 * cited by the latest answer lift and take the accent colour.
 */
export function ClearanceRail({ user, summary, error, citedIds, open }: ClearanceRailProps) {
  let order = 0;

  return (
    <aside className="sr-rail" data-open={open} aria-label="What you can search">
      <div className="sr-person">
        <span className="sr-avatar" data-size="lg" aria-hidden="true">
          {user.accent}
        </span>
        <div>
          <div className="sr-person-name">{user.name}</div>
          <div className="sr-person-role">
            {roleLabel(user.role)}, {user.department}
          </div>
        </div>
      </div>

      <section>
        <h2 className="sr-section-title">
          What you can search
          <Tip label="About access">
            Search only reads documents this identity may open. Locked shelves are never searched and never reach
            the model.
          </Tip>
        </h2>

        {error ? <p className="sr-warn-text">{error}</p> : null}

        {!summary && !error ? (
          <div className="sr-skeleton" aria-label="Loading">
            <div className="sr-skel" style={{ width: "70%" }} />
            <div className="sr-skel" style={{ width: "54%" }} />
            <div className="sr-skel" style={{ width: "62%" }} />
          </div>
        ) : null}

        {summary ? (
          <>
            <p className="sr-rail-count">{plural(summary.searchable_count, "document")} searchable now</p>
            {/* Keyed on the identity so the shelf re-stacks when it changes. */}
            <div className="sr-shelf" key={user.email}>
              {summary.departments.map((department) => {
                const readable = department.documents;
                const name = departmentLabel(department.code) || department.name;

                return (
                  <div className="sr-shelf-row" key={department.code}>
                    <div className="sr-shelf-head" data-locked={readable.length === 0}>
                      <span>{name}</span>
                      <span className="sr-shelf-count">
                        {readable.length === 0 ? "No access" : readable.length}
                      </span>
                    </div>
                    <div className="sr-spines" aria-hidden="true">
                      {readable.map((document) => (
                        <span
                          key={document.id}
                          className="sr-spine"
                          title={
                            document.status === "INDEXED"
                              ? document.title
                              : `${document.title} (${statusLabel(document.status).toLowerCase()})`
                          }
                          data-cited={citedIds.has(document.id)}
                          data-state={spineState(document.status)}
                          style={{ "--i": order++ } as CSSProperties}
                        />
                      ))}
                      {readable.length === 0 ? (
                        <span className="sr-locked" style={{ "--i": order++ } as CSSProperties}>
                          <Lock size={12} aria-hidden="true" />
                          Locked
                        </span>
                      ) : null}
                    </div>
                    {readable.length > 0 ? (
                      <ul className="sr-visually-hidden">
                        {readable.map((document) => (
                          <li key={document.id}>
                            {document.title}, {statusLabel(document.status)}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </>
        ) : null}
      </section>

      <p className="sr-rail-note">Demo identity, picked from the menu. Switching it changes what search can read.</p>
    </aside>
  );
}
