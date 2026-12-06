import { Fragment, type ReactNode } from "react";

import { splitCitation } from "../../lib/labels";
import type { Citation } from "../../types";
import { Cite } from "./Cite";
import type { Hot } from "./types";

interface AnswerTextProps {
  text: string;
  citations: Citation[];
  entryId: string;
  hot: Hot | null;
  onHot: (hot: Hot | null) => void;
}

const TOKEN = /(\*\*[^*]+\*\*|\[S\d+\])/g;

/**
 * Renders the small markdown subset the model produces: paragraphs, "- "
 * lists, **bold** and [S#] markers. Markers are matched by source id (ids
 * can skip numbers, e.g. S1 and S8) and numbered by their place in the
 * source list; a marker with no matching source is dropped.
 */
export function AnswerText({ text, citations, entryId, hot, onHot }: AnswerTextProps) {
  const inline = (line: string): ReactNode[] =>
    line
      .split(TOKEN)
      .filter(Boolean)
      .map((part, index) => {
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
          return <strong key={index}>{part.slice(2, -2)}</strong>;
        }

        const marker = /^\[(S\d+)\]$/.exec(part);
        if (marker) {
          const position = citations.findIndex((citation) => citation.source_id === marker[1]);
          if (position === -1) return null;
          return (
            <Cite
              key={index}
              number={position + 1}
              sourceId={marker[1]}
              title={splitCitation(citations[position].citation).title}
              entryId={entryId}
              hot={hot}
              onHot={onHot}
            />
          );
        }

        return <Fragment key={index}>{part}</Fragment>;
      });

  const blocks: ReactNode[] = [];
  let list: string[] = [];

  const flushList = () => {
    if (list.length === 0) return;
    blocks.push(
      <ul key={`list-${blocks.length}`}>
        {list.map((item, index) => (
          <li key={index}>{inline(item)}</li>
        ))}
      </ul>,
    );
    list = [];
  };

  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    if (bullet) {
      list.push(bullet[1]);
      continue;
    }
    flushList();
    if (line.trim()) {
      blocks.push(<p key={`p-${blocks.length}`}>{inline(line.trim())}</p>);
    }
  }
  flushList();

  return <div className="sr-answer">{blocks}</div>;
}
