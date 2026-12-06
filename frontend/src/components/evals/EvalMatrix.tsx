import type { CSSProperties } from "react";

import { groupByDepartment, matchesFilter, rolesIn, verdictOf, type PairFilter } from "../../lib/evals";
import { roleLabel } from "../../lib/labels";
import type { EvalPair } from "../../types";
import { VerdictIcon } from "./verdictIcons";

interface EvalMatrixProps {
  pairs: EvalPair[];
  filter: PairFilter;
  selected: EvalPair | null;
  onSelect: (pair: EvalPair, from: HTMLElement) => void;
}

/**
 * Every question (rows, grouped by the department holding the answer) asked
 * as each role (columns). A role's column shows where it gets answers and
 * where it is refused. On narrow screens the cells wrap under the question
 * and name their role.
 */
export function EvalMatrix({ pairs, filter, selected, onSelect }: EvalMatrixProps) {
  const roles = rolesIn(pairs);
  const groups = groupByDepartment(pairs.filter((pair) => matchesFilter(pair, filter)));
  const grid = { "--roles": roles.length } as CSSProperties;
  // Running row number across groups, for the staggered entrance.
  const rowOf = new Map(groups.flatMap((group) => group.questions).map((question, index) => [question.case, index + 1]));

  return (
    <div className="sr-mx" style={grid}>
      <div className="sr-mx-head" aria-hidden="true">
        <span className="sr-mx-corner">Asked as</span>
        {roles.map((role) => (
          <span key={role} className="sr-mx-role">
            {roleLabel(role)}
          </span>
        ))}
      </div>

      {groups.map((group) => (
        <section key={group.id} className="sr-mx-group" aria-labelledby={`mx-${group.id}`}>
          <h3 id={`mx-${group.id}`} className="sr-mx-group-title">
            {group.label}
          </h3>
          <ul className="sr-mx-rows">
            {group.questions.map((question) => {
              return (
                <li key={question.case} className="sr-mx-row" style={{ "--row": rowOf.get(question.case) } as CSSProperties}>
                  <span className="sr-mx-question">
                    {question.question}
                    {question.style === "paraphrase" ? <span className="sr-mx-tag">Reworded</span> : null}
                  </span>
                  {[...question.pairs].sort((a, b) => roles.indexOf(a.role) - roles.indexOf(b.role)).map((pair) => {
                    const verdict = verdictOf(pair);
                    const isSelected = selected?.case === pair.case && selected.role === pair.role;
                    return (
                      <button
                        key={pair.role}
                        type="button"
                        className="sr-mx-cell"
                        data-tone={verdict.tone}
                        aria-pressed={isSelected}
                        aria-label={`As ${roleLabel(pair.role)}: ${verdict.label}. Show the answer.`}
                        title={`${roleLabel(pair.role)}: ${verdict.label}`}
                        style={{ gridColumn: roles.indexOf(pair.role) + 2 }}
                        onClick={(event) => onSelect(pair, event.currentTarget)}
                      >
                        <VerdictIcon pair={pair} size={15} />
                        <span className="sr-mx-cell-role">{roleLabel(pair.role)}</span>
                      </button>
                    );
                  })}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
