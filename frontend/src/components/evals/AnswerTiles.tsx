import { ofPairs, percent } from "../../lib/evals";
import type { EndToEndEval } from "../../types";
import { Tip } from "../Tip";
import { Meter } from "./Meter";

interface Tile {
  label: string;
  rate: number | null;
  pairs: number;
  tip: string;
}

/** Headline rates from the end-to-end run, one tile each. */
export function AnswerTiles({ answers }: { answers: EndToEndEval }) {
  const tiles: Tile[] = [
    {
      label: "Correct when allowed",
      rate: answers.correct,
      pairs: answers.allowed_pairs,
      tip: "The role may read the answer, and the reply stated every expected fact.",
    },
    {
      label: "Refused without access",
      rate: answers.refused_cleanly,
      pairs: answers.denied_pairs,
      tip: "The role may not read the answer, and the reply refused without giving any expected fact away.",
    },
    {
      label: "Cites the right document",
      rate: answers.cites_answer_document,
      pairs: answers.allowed_pairs,
      tip: "At least one citation points at a document that holds the answer.",
    },
    {
      label: "Refused when nothing answers it",
      rate: answers.not_in_corpus_refused,
      pairs: answers.not_in_corpus_pairs,
      tip: "No document answers the question, and the reply said so instead of guessing.",
    },
  ];

  return (
    <ul className="sr-tiles">
      {tiles
        .filter((tile) => tile.pairs > 0)
        .map((tile) => (
          <li key={tile.label} className="sr-tile">
            <span className="sr-tile-label">
              {tile.label}
              <Tip label={`About ${tile.label.toLowerCase()}`}>{tile.tip}</Tip>
            </span>
            <span className="sr-tile-value">{percent(tile.rate)}</span>
            <Meter value={tile.rate} emphasis />
            <span className="sr-tile-sub">{ofPairs(tile.rate, tile.pairs)}</span>
          </li>
        ))}
    </ul>
  );
}
