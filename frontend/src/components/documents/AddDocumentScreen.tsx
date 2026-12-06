import { CircleAlert, CircleCheck, FileText, LoaderCircle, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState, type DragEvent } from "react";

import { updateDocumentPolicy, uploadDocument } from "../../lib/api";
import { formatAgo, formatBytes } from "../../lib/format";
import { FOLDERS, audienceLabel, departmentLabel, plural, statusLabel, type FolderId } from "../../lib/labels";
import {
  EMPTY_DRAFT,
  UPLOAD_EXTENSIONS,
  policyProblem,
  toPayload,
  uploadProblem,
  type PolicyDraft,
} from "../../lib/policy";
import type { AdminDocument, DemoUser, DocumentDetail, PolicyOptions } from "../../types";
import { Tip } from "../Tip";
import { AccessPreviewPanel } from "./AccessPreviewPanel";
import { PolicyEditor } from "./PolicyEditor";
import { ReaderList } from "./ReaderList";

interface AddDocumentScreenProps {
  user: DemoUser;
  documents: AdminDocument[];
  options: PolicyOptions | null;
  loadError: string | null;
  onAdded: () => void;
  onOpen: (documentId: number) => void;
  onToast: (text: string) => void;
}

type Phase = "idle" | "uploading" | "setting";

/** A document that was uploaded but whose access wasn't saved yet. */
interface Unfinished {
  id: number;
  title: string;
}

export function AddDocumentScreen({
  user,
  documents,
  options,
  loadError,
  onAdded,
  onOpen,
  onToast,
}: AddDocumentScreenProps) {
  const [file, setFile] = useState<File | null>(null);
  const [folder, setFolder] = useState<FolderId | null>(null);
  const [draft, setDraft] = useState<PolicyDraft>(EMPTY_DRAFT);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [unfinished, setUnfinished] = useState<Unfinished | null>(null);
  const [result, setResult] = useState<DocumentDetail | null>(null);
  const [showProblems, setShowProblems] = useState(false);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const fileHintId = useId();

  const busy = phase !== "idle";
  const fileProblem = file ? uploadProblem(file) : "Choose a file.";
  const accessProblem = policyProblem(draft);
  const folderProblem = folder ? null : "Choose the department that owns it.";
  const problems = unfinished ? [accessProblem] : [fileProblem, folderProblem, accessProblem];
  const firstProblem = problems.find(Boolean) ?? null;

  useEffect(() => {
    if (result) resultRef.current?.focus();
  }, [result]);

  const pick = (next: File | null | undefined) => {
    if (!next || unfinished) return;
    setFile(next);
    setError(null);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (!busy) pick(event.dataTransfer.files[0]);
  };

  const reset = () => {
    setFile(null);
    setFolder(null);
    setDraft(EMPTY_DRAFT);
    setError(null);
    setUnfinished(null);
    setShowProblems(false);
  };

  const finish = (detail: DocumentDetail) => {
    setResult(detail);
    reset();
    onAdded();
    onToast(`Added "${detail.title}". Indexing started.`);
  };

  const setAccess = async (target: Unfinished) => {
    const payload = toPayload(draft);
    if (!payload) return;
    setPhase("setting");
    try {
      finish(await updateDocumentPolicy(user.email, target.id, payload));
    } catch (err) {
      // The file is stored but stays hidden from search until access is set.
      setUnfinished(target);
      const reason = (err instanceof Error ? err.message : "unknown error").replace(/[.\s]*$/, ".");
      setError(
        `"${target.title}" was uploaded, but its access wasn't saved: ${reason} It stays hidden from search until access is set.`,
      );
      onAdded();
    } finally {
      setPhase("idle");
    }
  };

  const submit = async () => {
    setShowProblems(true);
    if (firstProblem || busy) return;

    if (unfinished) {
      await setAccess(unfinished);
      return;
    }

    if (!file || !folder) return;
    setError(null);
    setPhase("uploading");

    let uploaded: DocumentDetail;
    try {
      uploaded = (await uploadDocument(user.email, folder, file)).document;
    } catch (err) {
      setError(err instanceof Error ? err.message : "The upload failed. Try again.");
      setPhase("idle");
      return;
    }

    await setAccess({ id: uploaded.id, title: uploaded.title });
  };

  const recent = documents
    .filter((document) => document.status !== "DELETED")
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
    .slice(0, 6);

  return (
    <div className="sr-docs">
      <div className="sr-docs-head">
        <div>
          <h1 className="sr-h1">Add a document</h1>
          <div className="sr-muted">Upload a file and choose who can read it. It becomes searchable once indexed.</div>
        </div>
      </div>

      <div className="sr-add-grid">
        <div className="sr-add-main">
          {result ? (
            <section className="sr-result" aria-labelledby="added-title">
              <div className="sr-result-head">
                <CircleCheck size={20} aria-hidden="true" />
                <h2 id="added-title" ref={resultRef} tabIndex={-1}>
                  Added "{result.title}"
                </h2>
              </div>
              <dl className="sr-kv">
                <dt>Added by</dt>
                <dd>
                  {result.created_by?.name ?? user.name}
                  <span className="sr-kv-when">{formatAgo(result.created_at)}</span>
                </dd>
                <dt>Department</dt>
                <dd>{departmentLabel(result.owner_department.code) || result.owner_department.name}</dd>
                <dt>Who can read</dt>
                <dd>
                  {audienceLabel(result.access_scope, result.audience)}
                  <span className="sr-kv-when">{plural(result.readers.length, "person", "people")}</span>
                </dd>
                <dt>Status</dt>
                <dd>
                  <span className="sr-badge" data-tone={result.status}>
                    {statusLabel(result.status)}
                  </span>
                </dd>
              </dl>
              <ReaderList readers={result.readers} limit={5} />
              <div className="sr-result-actions">
                <button type="button" className="sr-btn sr-btn-quiet" onClick={() => onOpen(result.id)}>
                  Open in Documents
                </button>
                <button type="button" className="sr-btn sr-btn-primary" onClick={() => setResult(null)}>
                  Add another
                </button>
              </div>
            </section>
          ) : (
            <form
              className="sr-add-form"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <fieldset className="sr-field" disabled={busy || Boolean(unfinished)}>
                <legend className="sr-label">File</legend>
                <div
                  className="sr-drop"
                  data-dragging={dragging}
                  data-filled={Boolean(file)}
                  data-invalid={Boolean(file && fileProblem)}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (!busy && !unfinished) setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                >
                  <input
                    ref={inputRef}
                    type="file"
                    className="sr-visually-hidden"
                    tabIndex={-1}
                    aria-hidden="true"
                    accept={UPLOAD_EXTENSIONS.join(",")}
                    onChange={(event) => {
                      pick(event.target.files?.[0]);
                      // Allow choosing the same file again after a failure.
                      event.target.value = "";
                    }}
                  />
                  {file ? (
                    <div className="sr-drop-file">
                      <FileText size={20} aria-hidden="true" />
                      <span className="sr-drop-name">{file.name}</span>
                      <span className="sr-drop-size">{formatBytes(file.size)}</span>
                      <button type="button" className="sr-btn sr-btn-quiet" onClick={() => inputRef.current?.click()}>
                        Change
                      </button>
                    </div>
                  ) : (
                    <div className="sr-drop-empty">
                      <Upload size={20} aria-hidden="true" />
                      <span>Drop a file here</span>
                      <button
                        type="button"
                        className="sr-btn sr-btn-quiet"
                        aria-describedby={fileHintId}
                        onClick={() => inputRef.current?.click()}
                      >
                        Choose a file
                      </button>
                    </div>
                  )}
                </div>
                <span id={fileHintId} className="sr-help">
                  PDF, Word, Excel, CSV, Markdown or text, up to 50 MB.
                </span>
                {file && fileProblem ? <span className="sr-warn-text">{fileProblem}</span> : null}
                {!file && showProblems ? <span className="sr-warn-text">{fileProblem}</span> : null}
              </fieldset>

              <fieldset className="sr-field" disabled={busy || Boolean(unfinished)}>
                <legend className="sr-label sr-label-row">
                  Owned by
                  <Tip label="About the owning department">
                    The department whose folder stores the file. It doesn't decide who can read it.
                  </Tip>
                </legend>
                <div className="sr-seg" role="radiogroup" aria-label="Owned by">
                  {FOLDERS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={folder === item.id}
                      onClick={() => setFolder(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                {folderProblem && showProblems ? <span className="sr-warn-text">{folderProblem}</span> : null}
              </fieldset>

              {options ? (
                <PolicyEditor
                  draft={draft}
                  options={options}
                  disabled={busy}
                  problem={accessProblem}
                  showProblem={showProblems}
                  onChange={setDraft}
                />
              ) : (
                <p className="sr-muted">{loadError ? "Access options couldn't load." : "Loading access options"}</p>
              )}

              {error ? (
                <div className="sr-alert" role="alert">
                  <CircleAlert size={16} aria-hidden="true" />
                  <div>{error}</div>
                </div>
              ) : null}

              <div className="sr-add-actions">
                <button type="submit" className="sr-btn sr-btn-primary" disabled={busy || !options}>
                  {busy ? <LoaderCircle className="sr-spin" size={15} aria-hidden="true" /> : null}
                  {phase === "uploading"
                    ? "Uploading"
                    : phase === "setting"
                      ? "Saving access"
                      : unfinished
                        ? "Save access"
                        : "Add document"}
                </button>
                {unfinished && !busy ? (
                  <button type="button" className="sr-btn sr-btn-quiet" onClick={() => onOpen(unfinished.id)}>
                    Open in Documents
                  </button>
                ) : null}
              </div>
            </form>
          )}
        </div>

        <aside className="sr-add-side">
          {!result ? (
            <div className="sr-panel">
              <AccessPreviewPanel email={user.email} draft={draft} title="Who will be able to read it" />
            </div>
          ) : null}

          <section className="sr-panel">
            <h3 className="sr-section-title">Recently added</h3>
            {recent.length === 0 ? (
              <p className="sr-readers-empty">Nothing yet.</p>
            ) : (
              <ul className="sr-recent">
                {recent.map((document) => (
                  <li key={document.id}>
                    <button type="button" className="sr-recent-item" onClick={() => onOpen(document.id)}>
                      <span className="sr-recent-title">{document.title}</span>
                      <span className="sr-recent-meta">
                        {document.created_by?.name ?? "Folder scan"}, {formatAgo(document.created_at)}
                      </span>
                      <span className="sr-badge" data-tone={document.status}>
                        {statusLabel(document.status)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
