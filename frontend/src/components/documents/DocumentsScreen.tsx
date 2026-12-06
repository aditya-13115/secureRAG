import { CircleAlert, FilePlus, LoaderCircle, RotateCcw } from "lucide-react";
import { useState } from "react";

import { formatDay } from "../../lib/format";
import { audienceLabel, departmentLabel, plural, statusLabel } from "../../lib/labels";
import type { AdminDocument, IngestionStatus, PolicyOptions } from "../../types";
import { DocumentDrawer } from "./DocumentDrawer";

type Filter = "all" | "pending" | "indexed" | "working" | "failed" | "deleted";

const FILTERS: Array<{ id: Filter; label: string; empty: string; match: (status: string) => boolean }> = [
  { id: "all", label: "All", empty: "No documents yet.", match: (status) => status !== "DELETED" },
  {
    id: "pending",
    label: "Needs access",
    empty: "Nothing is waiting. New documents appear here until you choose who can read them.",
    match: (status) => status === "PENDING_POLICY",
  },
  { id: "indexed", label: "Searchable", empty: "Nothing is searchable yet.", match: (status) => status === "INDEXED" },
  {
    id: "working",
    label: "Indexing",
    empty: "Nothing is being indexed right now.",
    match: (status) => status === "INDEXING" || status === "READY_FOR_INGESTION",
  },
  { id: "failed", label: "Failed", empty: "No failed documents.", match: (status) => status === "FAILED" },
  { id: "deleted", label: "Deleted", empty: "No deleted documents.", match: (status) => status === "DELETED" },
];

interface DocumentsScreenProps {
  email: string;
  documents: AdminDocument[];
  options: PolicyOptions | null;
  ingestion: IngestionStatus | null;
  loaded: boolean;
  loadError: string | null;
  /** Document to open on arrival (e.g. from Add document). */
  initialSelectedId?: number | null;
  onRefresh: () => Promise<void>;
  onAdd: () => void;
  onToast: (text: string) => void;
}

function Readers({ document }: { document: AdminDocument }) {
  if (document.status === "PENDING_POLICY") return <>Not set</>;
  if (document.status === "DELETED") return <>Nobody</>;

  return (
    <span className="sr-cell-stack">
      <span>{audienceLabel(document.access_scope, document.audience)}</span>
      {document.reader_count !== null ? (
        <span className="sr-cell-sub">{plural(document.reader_count, "person", "people")}</span>
      ) : null}
    </span>
  );
}

export function DocumentsScreen({
  email,
  documents,
  options,
  ingestion,
  loaded,
  loadError,
  initialSelectedId = null,
  onRefresh,
  onAdd,
  onToast,
}: DocumentsScreenProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<number | null>(initialSelectedId);
  const [retrying, setRetrying] = useState(false);

  const selected = documents.find((document) => document.id === selectedId) ?? null;
  const active = FILTERS.find((item) => item.id === filter) ?? FILTERS[0];
  const visible = documents.filter((document) => active.match(document.status));
  const needsAccess = documents.filter((document) => document.status === "PENDING_POLICY").length;
  const total = documents.filter((document) => document.status !== "DELETED").length;

  const retry = async () => {
    setRetrying(true);
    await onRefresh();
    setRetrying(false);
  };

  return (
    <div className="sr-docs">
      <div className="sr-docs-head">
        <div>
          <h1 className="sr-h1">Documents</h1>
          <div className="sr-muted">
            {!loaded
              ? loadError
                ? "Not loaded"
                : "Loading"
              : `${plural(total, "document")}${needsAccess ? `, ${needsAccess} waiting for access` : ""}`}
            {ingestion && (ingestion.active_job || ingestion.queue_depth > 0)
              ? `. Indexing ${plural(ingestion.queue_depth + (ingestion.active_job ? 1 : 0), "document")}`
              : ""}
          </div>
        </div>
        <button type="button" className="sr-btn sr-btn-primary" onClick={onAdd}>
          <FilePlus size={15} aria-hidden="true" />
          Add document
        </button>
      </div>

      {loadError ? (
        <div className="sr-alert" role="alert">
          <CircleAlert size={16} aria-hidden="true" />
          <div>
            {loaded ? `Couldn't refresh the list: ${loadError}` : loadError}
            <div className="sr-alert-actions">
              <button type="button" className="sr-btn sr-btn-quiet" disabled={retrying} onClick={() => void retry()}>
                {retrying ? (
                  <LoaderCircle className="sr-spin" size={14} aria-hidden="true" />
                ) : (
                  <RotateCcw size={14} aria-hidden="true" />
                )}
                Try again
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="sr-tabs" role="tablist" aria-label="Filter by status">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            className="sr-tab"
            aria-selected={filter === item.id}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
            <span className="sr-count">
              {loaded ? documents.filter((document) => item.match(document.status)).length : ""}
            </span>
          </button>
        ))}
      </div>

      {!loaded && !loadError ? (
        <div className="sr-skeleton" aria-label="Loading documents">
          <div className="sr-skel" style={{ width: "100%" }} />
          <div className="sr-skel" style={{ width: "100%" }} />
          <div className="sr-skel" style={{ width: "100%" }} />
        </div>
      ) : null}

      {loaded && visible.length > 0 ? (
        <table className="sr-table">
          <thead>
            <tr>
              <th scope="col">Document</th>
              <th scope="col">Department</th>
              <th scope="col">Who can read</th>
              <th scope="col">Added by</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((document) => (
              <tr
                key={document.id}
                aria-selected={document.id === selectedId}
                data-deleted={document.status === "DELETED"}
                onClick={() => setSelectedId(document.id)}
              >
                <td data-label="Document">
                  <button
                    type="button"
                    className="sr-doc-title"
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelectedId(document.id);
                    }}
                  >
                    {document.title}
                  </button>
                  <div className="sr-doc-file">{document.relative_path}</div>
                </td>
                <td data-label="Department">
                  {departmentLabel(document.owner_department.code) || document.owner_department.name}
                </td>
                <td data-label="Who can read" data-pending={document.status === "PENDING_POLICY"}>
                  <Readers document={document} />
                </td>
                <td data-label="Added by">
                  <span className="sr-cell-stack">
                    <span>{document.created_by?.name ?? "Folder scan"}</span>
                    <span className="sr-cell-sub">{formatDay(document.created_at)}</span>
                  </span>
                </td>
                <td data-label="Status">
                  <span className="sr-badge" data-tone={document.status}>
                    {statusLabel(document.status)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {loaded && visible.length === 0 ? <div className="sr-docs-empty">{active.empty}</div> : null}

      {selected ? (
        <DocumentDrawer
          key={selected.id}
          email={email}
          document={selected}
          options={options}
          onClose={() => setSelectedId(null)}
          onChanged={() => void onRefresh()}
          onToast={onToast}
        />
      ) : null}
    </div>
  );
}
