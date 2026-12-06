import { X } from "lucide-react";
import { useEffect, useRef } from "react";

import { expectedLabel, verdictOf } from "../../lib/evals";
import { plural, roleLabel } from "../../lib/labels";
import type { EvalPair } from "../../types";
import { VerdictIcon } from "./verdictIcons";
import { PlainAnswer } from "./PlainAnswer";

interface EvalPairDrawerProps {
  pair: EvalPair;
  onClose: () => void;
}

function modelLine(pair: EvalPair): string {
  if (!pair.reached_model) return "Refused before reaching the model, so no tokens were spent.";
  if (pair.latency_ms === null) return "Sent to the model.";
  return `Sent to the model; the reply took ${(pair.latency_ms / 1000).toFixed(1)} s.`;
}

/** One question asked as one role: what was expected, what came back, and from where. */
export function EvalPairDrawer({ pair, onClose }: EvalPairDrawerProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const verdict = verdictOf(pair);

  useEffect(() => {
    closeRef.current?.focus();
  }, [pair.case, pair.role]);

  return (
    <aside
      className="sr-drawer"
      aria-label={`Answer as ${roleLabel(pair.role)}`}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <div className="sr-drawer-head">
        <div>
          <h2 className="sr-drawer-title">{pair.question}</h2>
          <div className="sr-muted">Asked as {roleLabel(pair.role)}</div>
        </div>
        <button ref={closeRef} type="button" className="sr-icon-btn" aria-label="Close" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="sr-drawer-body">
        <div className="sr-verdict" data-tone={verdict.tone}>
          <VerdictIcon pair={pair} size={16} />
          {verdict.label}
        </div>

        <dl className="sr-kv">
          <dt>Expected</dt>
          <dd>{expectedLabel(pair.expected)}</dd>
          {pair.expected === "answer" ? (
            <>
              <dt>Facts</dt>
              <dd>
                {pair.facts_stated} of {plural(pair.facts_total, "expected fact")} stated
              </dd>
            </>
          ) : null}
          <dt>Model</dt>
          <dd>{modelLine(pair)}</dd>
        </dl>

        <section>
          <h3 className="sr-section-title">Answer</h3>
          {pair.answer ? <PlainAnswer text={pair.answer} /> : <p className="sr-muted">No answer was saved.</p>}
        </section>

        <section>
          <h3 className="sr-section-title">Cited</h3>
          {pair.citations.length === 0 ? (
            <p className="sr-muted">Nothing.</p>
          ) : (
            <ul className="sr-eval-files">
              {pair.citations.map((citation) => (
                <li key={citation.source_id}>
                  <span className="sr-eval-marker">{citation.source_id}</span>
                  <span className="sr-doc-file">{citation.document}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {pair.relevant.length > 0 ? (
          <section>
            <h3 className="sr-section-title">Where the answer is</h3>
            <ul className="sr-eval-files">
              {pair.relevant.map((path) => (
                <li key={path}>
                  <span className="sr-doc-file">{path}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </aside>
  );
}
