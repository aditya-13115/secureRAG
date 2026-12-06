import { CircleAlert, LoaderCircle, Lock, RotateCcw } from "lucide-react";
import { useEffect, useRef } from "react";

import type { ChatEntry } from "../../hooks/useChat";
import { isRefusal, plural } from "../../lib/labels";
import type { DemoUser } from "../../types";
import { ChatComposer } from "../ChatComposer";
import { AnswerText } from "./AnswerText";
import { SourceList } from "./SourceList";
import type { Hot } from "./types";

interface AskScreenProps {
  user: DemoUser;
  entries: ChatEntry[];
  draft: string;
  pending: boolean;
  searchable: number | null;
  suggestions: string[];
  hot: Hot | null;
  departmentOf: (documentId: number | null) => string | null;
  onDraft: (value: string) => void;
  onAsk: (question: string) => void;
  onRetry: (entry: ChatEntry) => void;
  onHot: (hot: Hot | null) => void;
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function AskScreen({
  user,
  entries,
  draft,
  pending,
  searchable,
  suggestions,
  hot,
  departmentOf,
  onDraft,
  onAsk,
  onRetry,
  onHot,
}: AskScreenProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const firstName = user.name.split(" ")[0];

  // Follow the newest entry as it is added and answered.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (scroller) {
      scroller.scrollTo({ top: scroller.scrollHeight, behavior: reducedMotion() ? "auto" : "smooth" });
    }
  }, [entries]);

  const searching =
    searchable === null ? "Searching the documents you can read" : `Searching ${plural(searchable, "document")} you can read`;

  return (
    <main className="sr-main">
      <div className="sr-scroll" ref={scrollRef}>
        <div className="sr-column">
          {entries.length === 0 ? (
            <div className="sr-empty">
              <h1>Ask the documents {firstName} can open</h1>
              <p className="sr-empty-lede">
                {searchable === null
                  ? "Answers come only from documents this identity may read, each claim linked to its source."
                  : `Answers come from ${plural(searchable, "document")}, each claim linked to its source. Anything outside this identity's access is never searched.`}
              </p>
              <div className="sr-suggestions">
                {suggestions.map((question) => (
                  <button
                    key={question}
                    type="button"
                    className="sr-suggestion"
                    disabled={pending}
                    onClick={() => onAsk(question)}
                  >
                    <span>{question}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="sr-thread" aria-live="polite">
              {entries.map((entry) => {
                const response = entry.response;
                const refused = response ? isRefusal(response.answer) : false;

                return (
                  <article className="sr-entry" key={entry.id} aria-busy={entry.status === "pending"}>
                    <h2 className="sr-question">{entry.question}</h2>

                    {entry.status === "pending" ? (
                      <>
                        <div className="sr-pending-label">
                          <LoaderCircle className="sr-spin" size={15} aria-hidden="true" />
                          {searching}
                        </div>
                        <div className="sr-skeleton" aria-hidden="true">
                          <div className="sr-skel" style={{ width: "92%" }} />
                          <div className="sr-skel" style={{ width: "84%" }} />
                          <div className="sr-skel" style={{ width: "56%" }} />
                        </div>
                      </>
                    ) : null}

                    {entry.status === "error" ? (
                      <div className="sr-alert" role="alert">
                        <CircleAlert size={16} aria-hidden="true" />
                        <div>
                          {entry.error}
                          <div className="sr-alert-actions">
                            <button
                              type="button"
                              className="sr-btn sr-btn-quiet"
                              disabled={pending}
                              onClick={() => onRetry(entry)}
                            >
                              <RotateCcw size={14} aria-hidden="true" />
                              Try again
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    {response && refused ? (
                      <div className="sr-refusal">
                        <Lock size={15} aria-hidden="true" />
                        <span>{response.answer}</span>
                      </div>
                    ) : null}

                    {response && !refused ? (
                      <>
                        <AnswerText
                          text={response.answer}
                          citations={response.citations}
                          entryId={entry.id}
                          hot={hot}
                          onHot={onHot}
                        />
                        {response.citations.length > 0 ? (
                          <div className="sr-inline-sources">
                            <SourceList
                              citations={response.citations}
                              entryId={entry.id}
                              hot={hot}
                              onHot={onHot}
                              departmentOf={departmentOf}
                            />
                          </div>
                        ) : null}
                      </>
                    ) : null}

                    {response ? (
                      <div className="sr-entry-meta">
                        <span>{plural(response.retrieval_count, "passage")} read</span>
                        <span>
                          {response.citations.length === 0 ? "No sources" : plural(response.citations.length, "source")}
                        </span>
                        <span>{entry.seconds.toFixed(1)} s</span>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="sr-composer-wrap">
        <div className="sr-column">
          <ChatComposer
            id={`question-${user.id}`}
            value={draft}
            disabled={pending}
            onChange={onDraft}
            onSubmit={() => {
              if (draft.trim() && !pending) onAsk(draft);
            }}
          />
        </div>
      </div>
    </main>
  );
}
