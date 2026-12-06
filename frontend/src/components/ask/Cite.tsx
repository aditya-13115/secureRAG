import type { Hot } from "./types";

interface CiteProps {
  number: number;
  sourceId: string;
  title: string;
  entryId: string;
  hot: Hot | null;
  onHot?: (hot: Hot | null) => void;
}

/** Citation marker: interactive inside answers, a plain label in source lists. */
export function Cite({ number, sourceId, title, entryId, hot, onHot }: CiteProps) {
  const isHot = hot?.entryId === entryId && hot.sourceId === sourceId;

  if (!onHot) {
    return (
      <span className="sr-cite" data-hot={isHot} aria-hidden="true">
        {number}
      </span>
    );
  }

  const enter = () => onHot({ entryId, sourceId });
  const leave = () => onHot(null);

  return (
    <button
      type="button"
      className="sr-cite"
      data-hot={isHot}
      aria-label={`Source ${number}: ${title}`}
      onMouseEnter={enter}
      onMouseLeave={leave}
      onFocus={enter}
      onBlur={leave}
    >
      {number}
    </button>
  );
}
