import { Check, CircleAlert, LoaderCircle, Lock, RotateCcw, ShieldAlert, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";

import { PAIR_FILTERS, isProblem, matchesFilter, verdictOf, type PairFilter, type Tone } from "../../lib/evals";
import { formatWhen } from "../../lib/format";
import { plural } from "../../lib/labels";
import type { EvalPair, EvalsReport } from "../../types";
import { Tip } from "../Tip";
import { AnswerTiles } from "./AnswerTiles";
import { EvalMatrix } from "./EvalMatrix";
import { EvalPairDrawer } from "./EvalPairDrawer";
import { LeakHero } from "./LeakHero";
import { RetrievalPanel } from "./RetrievalPanel";

interface EvalsScreenProps {
  report: EvalsReport | null;
  error: string | null;
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}

// Matches VerdictIcon, one entry per tone.
const LEGEND: Array<{ tone: Tone; label: string; icon: LucideIcon }> = [
  { tone: "ok", label: "Answered correctly", icon: Check },
  { tone: "neutral", label: "Refused, as it should", icon: Lock },
  { tone: "warn", label: "Needs a look", icon: CircleAlert },
  { tone: "danger", label: "Leaked", icon: ShieldAlert },
];

const HOW_TO_RUN =
  "Run from the project folder. Search: uv run python -m evals.retrieval_eval (local, free). " +
  "Answers: uv run python -m evals.rag_eval (calls Groq, about 75 requests). " +
  "Each run saves to evals/results and this page shows the newest one.";

function runLine(report: EvalsReport): string {
  const parts: string[] = [];
  if (report.retrieval) parts.push(`Search checked ${formatWhen(report.retrieval.run_at)}`);
  if (report.end_to_end) {
    const model = report.end_to_end.model ? ` with ${report.end_to_end.model}` : "";
    parts.push(`answers checked ${formatWhen(report.end_to_end.run_at)}${model}`);
  }
  const line = parts.join(", ");
  return line ? `${line.charAt(0).toUpperCase()}${line.slice(1)}.` : "";
}

export function EvalsScreen({ report, error, loading, refreshing, onRefresh }: EvalsScreenProps) {
  const [filter, setFilter] = useState<PairFilter>("all");
  const [selected, setSelected] = useState<EvalPair | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const answers = report?.end_to_end ?? null;
  const pairs = answers?.results ?? [];
  const stale = Boolean(report?.retrieval?.changed_since || answers?.changed_since);
  const empty = report !== null && !report.retrieval && !answers;
  const problems = pairs.filter(isProblem).length;
  const visible = pairs.filter((pair) => matchesFilter(pair, filter)).length;
  // The key lists only the outcomes this run has.
  const tones = new Set(pairs.map((pair) => verdictOf(pair).tone));

  const close = () => {
    setSelected(null);
    returnFocus.current?.focus();
  };

  return (
    <div className="sr-docs sr-evals">
      <div className="sr-docs-head">
        <div>
          <h1 className="sr-h1 sr-label-row">
            Evals
            <Tip label="How to run the evals">{HOW_TO_RUN}</Tip>
          </h1>
          <div className="sr-muted">{report ? runLine(report) || "No runs saved yet." : loading ? "Loading" : ""}</div>
        </div>
        <button type="button" className="sr-btn sr-btn-quiet" disabled={refreshing || loading} onClick={onRefresh}>
          {refreshing ? (
            <LoaderCircle className="sr-spin" size={14} aria-hidden="true" />
          ) : (
            <RotateCcw size={14} aria-hidden="true" />
          )}
          Refresh
        </button>
      </div>

      {error ? (
        <div className="sr-alert" role="alert">
          <CircleAlert size={16} aria-hidden="true" />
          <div>{report ? `Couldn't refresh: ${error}` : error}</div>
        </div>
      ) : null}

      {loading ? (
        <div className="sr-skeleton" aria-label="Loading eval results">
          <div className="sr-skel" style={{ width: "40%", height: 64 }} />
          <div className="sr-skel" style={{ width: "100%", height: 96 }} />
          <div className="sr-skel" style={{ width: "100%", height: 220 }} />
        </div>
      ) : null}

      {empty ? (
        <div className="sr-docs-empty sr-eval-empty">
          <p>No eval runs are saved yet.</p>
          <p className="sr-muted">
            From the project folder, run <code>uv run python -m evals.retrieval_eval</code> to check search (local, no
            API calls), then refresh this page.
          </p>
        </div>
      ) : null}

      {report && !empty ? (
        <div className="sr-eval-stack">
          {stale ? (
            <p className="sr-note" data-tone="warn">
              Documents or access changed after this run, so these numbers may be out of date. Run the evals again to
              check the current setup.
            </p>
          ) : null}
          {report.unscored_run ? (
            <p className="sr-note">
              A newer answers run hasn't been scored yet: it is still running or stopped early. This page shows the
              newest finished one.
            </p>
          ) : null}
          {report.retrieval && report.retrieval.acl_mismatches > 0 ? (
            <p className="sr-note" data-tone="warn">
              For {plural(report.retrieval.acl_mismatches, "role")}, the app's access rules differ from the eval's
              expected access table. Check the policy before trusting these numbers.
            </p>
          ) : null}

          <LeakHero report={report} />

          {answers ? <AnswerTiles answers={answers} /> : null}

          {report.retrieval ? <RetrievalPanel retrieval={report.retrieval} /> : null}

          {answers ? (
            <section className="sr-eval-section" aria-labelledby="matrix-title">
              <h2 id="matrix-title" className="sr-section-title sr-eval-title">
                Every question, asked as each role
                <Tip label="About this grid">
                  Each row is a question; each column is a role that asked it. Select a cell to read the answer the
                  model gave and the documents it cited.
                </Tip>
              </h2>

              <div className="sr-eval-bar">
                <div className="sr-tabs" role="tablist" aria-label="Filter answers">
                  {PAIR_FILTERS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      className="sr-tab"
                      aria-selected={filter === item.id}
                      onClick={() => setFilter(item.id)}
                    >
                      {item.label}
                      <span className="sr-count" data-alert={item.id === "problems" && problems > 0}>
                        {pairs.filter((pair) => matchesFilter(pair, item.id)).length}
                      </span>
                    </button>
                  ))}
                </div>
                <ul className="sr-legend" aria-label="Key">
                  {LEGEND.filter((item) => tones.has(item.tone)).map(({ tone, label, icon: Icon }) => (
                    <li key={tone} data-tone={tone}>
                      <Icon size={13} strokeWidth={2.25} aria-hidden="true" />
                      {label}
                    </li>
                  ))}
                </ul>
              </div>

              {visible === 0 ? (
                <p className="sr-docs-empty">{PAIR_FILTERS.find((item) => item.id === filter)?.empty}</p>
              ) : (
                <EvalMatrix
                  pairs={pairs}
                  filter={filter}
                  selected={selected}
                  onSelect={(pair, from) => {
                    returnFocus.current = from;
                    setSelected(pair);
                  }}
                />
              )}
            </section>
          ) : (
            <p className="sr-note">
              No scored answers run yet. Run <code>uv run python -m evals.rag_eval</code> to check answers end to end
              (it calls Groq).
            </p>
          )}
        </div>
      ) : null}

      {selected ? <EvalPairDrawer pair={selected} onClose={close} /> : null}
    </div>
  );
}
