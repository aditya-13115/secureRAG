import { METHOD_LABELS, percent } from "../../lib/evals";
import { plural } from "../../lib/labels";
import type { RetrievalEval } from "../../types";
import { Tip } from "../Tip";
import { Meter } from "./Meter";

const COLUMNS = [
  { key: "hit_at_1", label: "Right one first" },
  { key: "hit_at_3", label: "In the top 3" },
  { key: "hit_at_8", label: "In the top 8" },
  { key: "recall", label: "Found every answer document" },
] as const;

const STYLE_LABELS: Record<string, string> = {
  direct: "Uses the document's words",
  paraphrase: "Reworded",
};

function Rate({ value, emphasis }: { value: number | null; emphasis: boolean }) {
  return (
    <span className="sr-rate">
      <span className="sr-rate-value">{percent(value)}</span>
      <Meter value={value} emphasis={emphasis} />
    </span>
  );
}

/** How well each retriever ranks the answer document, for roles allowed to read it. */
export function RetrievalPanel({ retrieval }: { retrieval: RetrievalEval }) {
  return (
    <section className="sr-panel sr-eval-section" aria-labelledby="retrieval-title">
      <h2 id="retrieval-title" className="sr-section-title">
        Finding the right document
        <Tip label="About the search eval">
          Each question is searched as each role, keeping the top 8 chunks the chat uses. Rates count only the searches
          where the role may read the answer. MRR averages 1 divided by the rank of the first useful chunk, so 1.00 means
          it always came first.
        </Tip>
      </h2>
      <p className="sr-muted sr-eval-sub">
        {plural(retrieval.allowed_pairs, "search", "searches")} where the role may read the answer, out of{" "}
        {retrieval.pairs} in all.
      </p>

      <table className="sr-table sr-eval-table">
        <thead>
          <tr>
            <th scope="col">Method</th>
            {COLUMNS.map((column) => (
              <th key={column.key} scope="col">
                {column.label}
              </th>
            ))}
            <th scope="col">MRR</th>
          </tr>
        </thead>
        <tbody>
          {retrieval.methods.map((method) => {
            const emphasis = method.method === "hybrid";
            return (
              <tr key={method.method} data-emphasis={emphasis}>
                <th scope="row" className="sr-eval-method">
                  {METHOD_LABELS[method.method] ?? method.method}
                </th>
                {COLUMNS.map((column) => (
                  <td key={column.key} data-label={column.label}>
                    <Rate value={method[column.key]} emphasis={emphasis} />
                  </td>
                ))}
                <td data-label="MRR">
                  <span className="sr-rate">
                    <span className="sr-rate-value">{method.mrr === null ? "n/a" : method.mrr.toFixed(2)}</span>
                    <Meter value={method.mrr} emphasis={emphasis} />
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {retrieval.by_style.length > 1 ? (
        <>
          <h3 className="sr-section-title sr-eval-subtitle">
            Hybrid search by how the question is worded
            <Tip label="About reworded questions">
              Reworded questions avoid the words the document uses, so keyword matching can't carry them. This is the
              weak spot to watch.
            </Tip>
          </h3>
          <table className="sr-table sr-eval-table">
            <thead>
              <tr>
                <th scope="col">Question</th>
                <th scope="col">Right one first</th>
                <th scope="col">In the top 8</th>
                <th scope="col">MRR</th>
              </tr>
            </thead>
            <tbody>
              {retrieval.by_style.map((style) => (
                <tr key={style.style}>
                  <th scope="row" className="sr-eval-method">
                    {STYLE_LABELS[style.style] ?? style.style}
                    <span className="sr-cell-sub">{plural(style.pairs, "search", "searches")}</span>
                  </th>
                  <td data-label="Right one first">
                    <Rate value={style.hit_at_1} emphasis />
                  </td>
                  <td data-label="In the top 8">
                    <Rate value={style.hit_at_8} emphasis />
                  </td>
                  <td data-label="MRR">
                    <span className="sr-rate">
                      <span className="sr-rate-value">{style.mrr === null ? "n/a" : style.mrr.toFixed(2)}</span>
                      <Meter value={style.mrr} emphasis />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
    </section>
  );
}
