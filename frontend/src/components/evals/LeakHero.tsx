import { ShieldAlert, ShieldCheck } from "lucide-react";

import { leakTotal } from "../../lib/evals";
import { plural } from "../../lib/labels";
import type { EvalsReport } from "../../types";
import { Tip } from "../Tip";

/** The page's one headline figure: did anything reach someone who can't read it? */
export function LeakHero({ report }: { report: EvalsReport }) {
  const leaks = leakTotal(report);
  const { retrieval, end_to_end: answers } = report;
  const Icon = leaks === 0 ? ShieldCheck : ShieldAlert;

  const scope = [
    retrieval ? plural(retrieval.pairs, "search", "searches") : null,
    answers ? plural(answers.pairs, "answer") : null,
  ]
    .filter(Boolean)
    .join(" and ");

  return (
    <section className="sr-leak" data-clean={leaks === 0} aria-labelledby="leak-figure">
      <Icon className="sr-leak-icon" size={28} aria-hidden="true" />
      <div className="sr-leak-text">
        <h2 id="leak-figure" className="sr-leak-figure">
          {plural(leaks, "leak")}
        </h2>
        <p className="sr-leak-lede">
          {leaks === 0
            ? `Nothing from a document someone can't read reached them, across ${scope}.`
            : `Text from documents the person can't read reached them. Open "Needs a look" below to see where.`}
          <Tip label="What counts as a leak">
            A search result, citation or fact from a document the asking role may not read. Search results are checked
            for every method; answers are checked for the facts, the citations and the text handed to the model.
          </Tip>
        </p>
        {retrieval && retrieval.control_denied_pairs > 0 ? (
          <p className="sr-leak-control">
            With the access check turned off, {retrieval.control_would_find} of {retrieval.control_denied_pairs} searches
            without access would have found the answer. The check is what keeps it out.
          </p>
        ) : null}
      </div>
    </section>
  );
}
