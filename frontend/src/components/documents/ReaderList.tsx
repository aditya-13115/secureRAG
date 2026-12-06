import { useState } from "react";

import { departmentLabel, initials, roleLabel, viaLabel } from "../../lib/labels";
import type { Reader } from "../../types";
import { Tip } from "../Tip";

interface ReaderListProps {
  readers: Reader[];
  /** Who can read it now; when given, people gaining or losing access are marked. */
  before?: Reader[] | null;
  /** Rows shown before "Show all". */
  limit?: number;
}

type Row = Reader & { change: "gained" | "lost" | null };

function byName(a: Reader, b: Reader) {
  return a.name.localeCompare(b.name);
}

/**
 * People who can read a document. Leadership reads everything, so it is
 * summarised in one line; everyone else gets a row with the reason.
 */
export function ReaderList({ readers, before = null, limit = 8 }: ReaderListProps) {
  const [expanded, setExpanded] = useState(false);

  const leaders = readers.filter((reader) => reader.via === "GLOBAL").sort(byName);
  const ids = new Set(readers.map((reader) => reader.id));
  const beforeIds = before ? new Set(before.map((reader) => reader.id)) : null;

  const rows: Row[] = [
    ...readers
      .filter((reader) => reader.via !== "GLOBAL")
      .map((reader) => ({ ...reader, change: beforeIds && !beforeIds.has(reader.id) ? ("gained" as const) : null })),
    ...(before ?? [])
      .filter((reader) => reader.via !== "GLOBAL" && !ids.has(reader.id))
      .map((reader) => ({ ...reader, change: "lost" as const })),
  ].sort((a, b) => Number(Boolean(b.change)) - Number(Boolean(a.change)) || byName(a, b));

  const visible = expanded ? rows : rows.slice(0, limit);

  return (
    <div className="sr-readers">
      {rows.length === 0 ? (
        <p className="sr-readers-empty">Only leadership can read it.</p>
      ) : (
        <ul className="sr-reader-list">
          {visible.map((reader) => (
            <li className="sr-reader" key={`${reader.id}-${reader.change ?? "same"}`} data-change={reader.change ?? undefined}>
              <span className="sr-avatar" aria-hidden="true">
                {initials(reader.name)}
              </span>
              <span className="sr-reader-text">
                <span className="sr-reader-name">{reader.name}</span>
                <span className="sr-reader-role">
                  {roleLabel(reader.role)}, {departmentLabel(reader.department)}
                </span>
              </span>
              <span className="sr-reader-via">
                {reader.change === "gained" ? "Gains access" : reader.change === "lost" ? "Loses access" : viaLabel(reader.via)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {rows.length > limit ? (
        <button type="button" className="sr-link-btn" onClick={() => setExpanded((value) => !value)}>
          {expanded ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      ) : null}

      {leaders.length > 0 ? (
        <p className="sr-readers-leaders">
          <span>
            Plus leadership: {leaders.map((reader) => reader.name.split(" ")[0]).join(", ")}
          </span>
          <Tip label="About leadership access" align="end">
            {`${[...new Set(leaders.map((reader) => roleLabel(reader.role)))].join(", ")} can read every approved document, whatever its access.`}
          </Tip>
        </p>
      ) : null}
    </div>
  );
}
