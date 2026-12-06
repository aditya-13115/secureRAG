import { CircleAlert, LoaderCircle, RefreshCw, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useDocumentDetail } from "../../hooks/useDocumentDetail";
import { deleteDocument, reindexDocument, updateDocumentPolicy } from "../../lib/api";
import { formatBytes, formatWhen } from "../../lib/format";
import { classificationLabel, departmentLabel, plural, statusLabel } from "../../lib/labels";
import { draftFromDetail, policyProblem, samePolicy, toPayload, type PolicyDraft } from "../../lib/policy";
import type { AdminDocument, PolicyOptions } from "../../types";
import { ConfirmDialog } from "../ConfirmDialog";
import { AccessPreviewPanel } from "./AccessPreviewPanel";
import { describeAudit } from "./history";
import { PolicyEditor } from "./PolicyEditor";
import { ReaderList } from "./ReaderList";

interface DocumentDrawerProps {
  email: string;
  document: AdminDocument;
  options: PolicyOptions | null;
  onClose: () => void;
  onChanged: () => void;
  onToast: (text: string) => void;
}

type Busy = "save" | "reindex" | "delete" | null;

export function DocumentDrawer({ email, document, options, onClose, onChanged, onToast }: DocumentDrawerProps) {
  const { detail, error: loadError, replace } = useDocumentDetail(
    email,
    document.id,
    `${document.status}|${document.updated_at}`,
  );
  const [edited, setEdited] = useState<PolicyDraft | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [showProblem, setShowProblem] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const saved = detail ? draftFromDetail(detail) : null;
  const draft = edited ?? saved;
  const dirty = Boolean(edited && saved && !samePolicy(edited, saved));
  const problem = draft ? policyProblem(draft) : null;

  const status = detail?.status ?? document.status;
  const pending = status === "PENDING_POLICY";
  const deleted = status === "DELETED";
  const title = document.title;

  const run = async (kind: Exclude<Busy, null>, action: () => Promise<void>) => {
    setBusy(kind);
    setActionError(null);
    try {
      await action();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "That didn't work. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const save = () => {
    if (!draft) return;
    const payload = toPayload(draft);
    if (!payload) {
      setShowProblem(true);
      return;
    }
    void run("save", async () => {
      const next = await updateDocumentPolicy(email, document.id, payload);
      replace(next);
      setEdited(null);
      setShowProblem(false);
      onChanged();
      onToast(
        pending
          ? `Access set for "${title}". ${plural(next.reader_count ?? next.readers.length, "person", "people")} can read it once it's indexed.`
          : `Saved access for "${title}".`,
      );
    });
  };

  const reindex = () =>
    void run("reindex", async () => {
      replace(await reindexDocument(email, document.id));
      onChanged();
      onToast(`Indexing "${title}" again.`);
    });

  const remove = () =>
    void run("delete", async () => {
      await deleteDocument(email, document.id);
      setConfirming(false);
      onChanged();
      onToast(`Deleted "${title}".`);
      onClose();
    });

  return (
    <>
      <aside
        className="sr-drawer"
        aria-label={`Document: ${title}`}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !confirming && busy === null) onClose();
        }}
      >
        <div className="sr-drawer-head">
          <div>
            <h2 className="sr-drawer-title">{title}</h2>
            <div className="sr-doc-file">{document.relative_path}</div>
          </div>
          <button ref={closeRef} type="button" className="sr-icon-btn" aria-label="Close" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="sr-drawer-body">
          <div className="sr-badges">
            <span className="sr-badge" data-tone={status}>
              {statusLabel(status)}
            </span>
            <span className="sr-badge" data-tone={detail?.classification ?? document.classification}>
              {classificationLabel(detail?.classification ?? document.classification)}
            </span>
            <span className="sr-count">Version {detail?.version ?? document.version}</span>
          </div>

          {loadError ? (
            <div className="sr-alert" role="alert">
              <CircleAlert size={16} aria-hidden="true" />
              <div>{loadError}</div>
            </div>
          ) : null}

          {actionError ? (
            <div className="sr-alert" role="alert">
              <CircleAlert size={16} aria-hidden="true" />
              <div>{actionError}</div>
            </div>
          ) : null}

          {status === "FAILED" ? (
            <div className="sr-alert" role="alert">
              <CircleAlert size={16} aria-hidden="true" />
              <div>
                Indexing failed, so this document isn't searchable. Try again; if it fails again, check that the file
                opens and has readable text.
                <div className="sr-alert-actions">
                  <button type="button" className="sr-btn sr-btn-quiet" disabled={busy !== null} onClick={reindex}>
                    {busy === "reindex" ? (
                      <LoaderCircle className="sr-spin" size={14} aria-hidden="true" />
                    ) : (
                      <RefreshCw size={14} aria-hidden="true" />
                    )}
                    Index again
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {pending ? (
            <p className="sr-note" data-tone="warn">
              Hidden from search until you choose who can read it.
            </p>
          ) : null}

          {deleted ? (
            <p className="sr-note">
              Deleted {formatWhen(detail?.deleted_at ?? document.deleted_at)}
              {detail?.deleted_by ? ` by ${detail.deleted_by.name}` : ""}. It's out of search for everyone; the record
              stays for the audit trail.
            </p>
          ) : null}

          {detail && !detail.filesystem.exists && !deleted ? (
            <p className="sr-note" data-tone="warn">
              The file is missing from the documents folder, so it can't be indexed again.
            </p>
          ) : null}

          {!detail && !loadError ? (
            <div className="sr-skeleton" aria-label="Loading document">
              <div className="sr-skel" style={{ width: "80%" }} />
              <div className="sr-skel" style={{ width: "66%" }} />
              <div className="sr-skel" style={{ width: "72%" }} />
            </div>
          ) : null}

          {detail && draft ? (
            <>
              {dirty ? (
                <AccessPreviewPanel email={email} draft={draft} title="Readers after you save" before={detail.readers} />
              ) : (
                <section className="sr-access">
                  <h3 className="sr-section-title sr-access-title">
                    Readers
                    <span className="sr-count">{plural(detail.readers.length, "person", "people")}</span>
                  </h3>
                  {detail.readers.length === 0 ? (
                    <p className="sr-readers-empty">
                      {deleted ? "Nobody. Deleted documents leave search." : "Nobody yet."}
                    </p>
                  ) : (
                    <ReaderList readers={detail.readers} />
                  )}
                </section>
              )}

              {!deleted && options ? (
                <div className="sr-policy">
                  <PolicyEditor
                    draft={draft}
                    options={options}
                    disabled={busy !== null}
                    problem={problem}
                    showProblem={showProblem}
                    onChange={(update) => setEdited((current) => update(current ?? draft))}
                  />
                </div>
              ) : null}

              <dl className="sr-kv">
                <dt>Department</dt>
                <dd>{departmentLabel(detail.owner_department.code) || detail.owner_department.name}</dd>
                <dt>Added by</dt>
                <dd>
                  {detail.created_by?.name ?? "Found in the documents folder"}
                  <span className="sr-kv-when">{formatWhen(detail.created_at)}</span>
                </dd>
                <dt>Access set by</dt>
                <dd>
                  {detail.policy_updated_by ? (
                    <>
                      {detail.policy_updated_by.name}
                      <span className="sr-kv-when">{formatWhen(detail.policy_updated_at)}</span>
                    </>
                  ) : (
                    "Not set yet"
                  )}
                </dd>
                <dt>Indexed</dt>
                <dd>{detail.indexed_at ? formatWhen(detail.indexed_at) : "Not yet"}</dd>
                <dt>Size</dt>
                <dd>{formatBytes(detail.file_size)}</dd>
              </dl>

              {detail.audit_logs.length > 0 ? (
                <section>
                  <h3 className="sr-section-title">History</h3>
                  <ol className="sr-audit">
                    {detail.audit_logs.map((log) => (
                      <li key={log.id} data-action={log.action}>
                        {describeAudit(log, options)}
                        {log.actor ? <span className="sr-audit-by"> by {log.actor.name}</span> : null}
                        <span className="sr-audit-when">{formatWhen(log.created_at)}</span>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}
            </>
          ) : null}
        </div>

        {!deleted && detail ? (
          <div className="sr-drawer-foot">
            <button
              type="button"
              className="sr-btn sr-btn-danger-quiet"
              disabled={busy !== null}
              onClick={() => setConfirming(true)}
            >
              <Trash2 size={14} aria-hidden="true" />
              Delete
            </button>
            <div className="sr-foot-actions">
              {status === "INDEXED" && !dirty ? (
                <button type="button" className="sr-btn sr-btn-quiet" disabled={busy !== null} onClick={reindex}>
                  {busy === "reindex" ? (
                    <LoaderCircle className="sr-spin" size={14} aria-hidden="true" />
                  ) : (
                    <RefreshCw size={14} aria-hidden="true" />
                  )}
                  Index again
                </button>
              ) : null}
              {pending || dirty ? (
                <button
                  type="button"
                  className="sr-btn sr-btn-primary"
                  disabled={busy !== null || (Boolean(problem) && showProblem)}
                  onClick={save}
                >
                  {busy === "save" ? <LoaderCircle className="sr-spin" size={14} aria-hidden="true" /> : null}
                  {pending ? "Set access and index" : "Save access"}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </aside>

      {/* Outside the drawer so the scrim covers the whole screen. */}
      {confirming ? (
        <ConfirmDialog
          title={`Delete "${title}"?`}
          body={[
            detail && detail.readers.length > 0
              ? `It leaves search at once for the ${plural(detail.readers.length, "person", "people")} who can read it now.`
              : "It leaves search at once.",
            "The file is removed; the record and its history stay in the audit log.",
          ]}
          confirmLabel="Delete document"
          busy={busy === "delete"}
          onCancel={() => setConfirming(false)}
          onConfirm={remove}
        />
      ) : null}
    </>
  );
}
