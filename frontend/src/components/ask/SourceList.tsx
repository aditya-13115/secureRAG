import { splitCitation } from "../../lib/labels";
import type { Citation } from "../../types";
import { Cite } from "./Cite";
import type { Hot } from "./types";

interface SourceListProps {
  citations: Citation[];
  entryId: string;
  hot: Hot | null;
  onHot: (hot: Hot | null) => void;
  /** Department name per document id, from what the identity can search. */
  departmentOf: (documentId: number | null) => string | null;
}

export function SourceList({ citations, entryId, hot, onHot, departmentOf }: SourceListProps) {
  return (
    <ol className="sr-source-list">
      {citations.map((citation, index) => {
        const { title, location } = splitCitation(citation.citation);
        const department = departmentOf(citation.document_id);
        const isHot = hot?.entryId === entryId && hot.sourceId === citation.source_id;

        return (
          <li
            key={citation.source_id}
            className="sr-source"
            data-hot={isHot}
            onMouseEnter={() => onHot({ entryId, sourceId: citation.source_id })}
            onMouseLeave={() => onHot(null)}
          >
            <Cite number={index + 1} sourceId={citation.source_id} title={title} entryId={entryId} hot={hot} />
            <span className="sr-source-title">{title}</span>
            {department || location ? (
              <span className="sr-source-meta">
                {department ? <span>{department}</span> : null}
                {location ? <span>{location}</span> : null}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
