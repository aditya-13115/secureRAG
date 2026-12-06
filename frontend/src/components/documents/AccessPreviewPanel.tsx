import { useAccessPreview } from "../../hooks/useAccessPreview";
import { plural } from "../../lib/labels";
import { toPayload, type PolicyDraft } from "../../lib/policy";
import type { Reader } from "../../types";
import { ReaderList } from "./ReaderList";

interface AccessPreviewPanelProps {
  email: string;
  draft: PolicyDraft;
  title: string;
  /** Who can read it now, to mark changes. */
  before?: Reader[] | null;
}

/** Live list of who a draft policy lets in, checked by the server. */
export function AccessPreviewPanel({ email, draft, title, before = null }: AccessPreviewPanelProps) {
  const payload = toPayload(draft);
  const { preview, stale, error, loading } = useAccessPreview(email, payload);

  return (
    <section className="sr-access" aria-live="polite" aria-busy={loading}>
      <h3 className="sr-section-title sr-access-title">
        {title}
        {payload && preview && !error ? (
          <span className="sr-count">
            {preview.readers.length} of {plural(preview.total_users, "person", "people")}
          </span>
        ) : null}
      </h3>

      {!payload ? <p className="sr-readers-empty">Choose who can read it to see who gets access.</p> : null}

      {payload && error ? <p className="sr-warn-text">{error}</p> : null}

      {payload && loading && !preview ? (
        <div className="sr-skeleton" aria-label="Checking access">
          <div className="sr-skel" style={{ width: "76%" }} />
          <div className="sr-skel" style={{ width: "62%" }} />
          <div className="sr-skel" style={{ width: "70%" }} />
        </div>
      ) : null}

      {payload && preview && !error ? (
        <div className="sr-access-list" data-stale={stale}>
          <ReaderList readers={preview.readers} before={before} />
        </div>
      ) : null}
    </section>
  );
}
