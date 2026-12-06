import { Check, CircleAlert } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { AdminGate } from "./components/AdminGate";
import { AskScreen } from "./components/ask/AskScreen";
import { ClearanceRail } from "./components/ask/ClearanceRail";
import { SourceList } from "./components/ask/SourceList";
import type { Hot } from "./components/ask/types";
import { AddDocumentScreen } from "./components/documents/AddDocumentScreen";
import { DocumentsScreen } from "./components/documents/DocumentsScreen";
import { EvalsScreen } from "./components/evals/EvalsScreen";
import { Header, type Screen } from "./components/Header";
import { demoUsers } from "./data/demoUsers";
import { useAccessSummary } from "./hooks/useAccessSummary";
import { useChat } from "./hooks/useChat";
import { useDocumentsAdmin } from "./hooks/useDocumentsAdmin";
import { useEvals } from "./hooks/useEvals";
import { departmentLabel, roleLabel } from "./lib/labels";
import { suggestionsFor } from "./lib/suggestions";
import type { DemoUser } from "./types";

// Matches require_policy_admin in app/auth/users.py.
const ADMIN_ROLES = new Set(["CEO", "CTO", "COFOUNDER"]);

const DEFAULT_USER = demoUsers.find((user) => user.email === "engineer@example.com") ?? demoUsers[0];
const ADMINS = demoUsers.filter((user) => ADMIN_ROLES.has(user.role));

interface Toast {
  id: number;
  text: string;
  tone?: "error";
}

interface AppProps {
  /** Present when the server requires the shared password (see SignInGate). */
  onSignOut?: () => Promise<void>;
}

function App({ onSignOut }: AppProps) {
  const [user, setUser] = useState<DemoUser>(DEFAULT_USER);
  const [screen, setScreen] = useState<Screen>("ask");
  const [railOpen, setRailOpen] = useState(false);
  const [hot, setHot] = useState<Hot | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  // Document to open when switching to the Documents screen.
  const [focusDocumentId, setFocusDocumentId] = useState<number | null>(null);

  const isAdmin = ADMIN_ROLES.has(user.role);
  const chat = useChat(user.email);
  const access = useAccessSummary(user.email, screen === "ask");
  // Polls the document list only where it is shown.
  const admin = useDocumentsAdmin(user.email, isAdmin && (screen === "documents" || screen === "add"));
  const evals = useEvals(user.email, isAdmin && screen === "evals");

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback(
    (text: string, tone?: Toast["tone"]) => setToast({ id: Date.now(), text, tone }),
    [],
  );

  const signOut = onSignOut
    ? () => {
        onSignOut().catch((problem: unknown) =>
          showToast(`Couldn't sign out: ${problem instanceof Error ? problem.message : String(problem)}`, "error"),
        );
      }
    : undefined;

  const switchUser = (next: DemoUser) => {
    if (next.email === user.email) return;
    // Aborts a question in flight so its answer can't land in the new
    // identity's conversation.
    chat.reset();
    setUser(next);
    setHot(null);
    setFocusDocumentId(null);
    showToast(`Now using SecureRAG as ${next.name}, ${roleLabel(next.role)}`);
  };

  const clearConversation = () => {
    chat.reset();
    setHot(null);
  };

  const goTo = (next: Screen) => {
    setRailOpen(false);
    if (next !== "documents") setFocusDocumentId(null);
    setScreen(next);
  };

  const openDocument = (documentId: number) => {
    setFocusDocumentId(documentId);
    setScreen("documents");
  };

  // The answer whose sources fill the side panel: the hovered one, else the latest with sources.
  const sourceEntry = useMemo(() => {
    if (hot) return chat.entries.find((entry) => entry.id === hot.entryId) ?? null;
    return (
      [...chat.entries].reverse().find((entry) => (entry.response?.citations.length ?? 0) > 0) ?? null
    );
  }, [chat.entries, hot]);

  const citedIds = useMemo(
    () =>
      new Set(
        (sourceEntry?.response?.citations ?? [])
          .map((citation) => citation.document_id)
          .filter((id): id is number => id !== null),
      ),
    [sourceEntry],
  );

  const departmentById = useMemo(() => {
    const map = new Map<number, string>();
    for (const department of access.summary?.departments ?? []) {
      for (const document of department.documents) {
        map.set(document.id, departmentLabel(department.code) || department.name);
      }
    }
    return map;
  }, [access.summary]);

  const departmentOf = useCallback(
    (documentId: number | null) => (documentId === null ? null : departmentById.get(documentId) ?? null),
    [departmentById],
  );

  return (
    <div
      className="sr-app"
      onKeyDown={(event) => {
        if (event.key === "Escape" && railOpen) setRailOpen(false);
      }}
    >
      <Header
        user={user}
        users={demoUsers}
        screen={screen}
        canClear={chat.entries.length > 0}
        railOpen={railOpen}
        onScreen={goTo}
        onUser={switchUser}
        onSignOut={signOut}
        onClear={clearConversation}
        onToggleRail={() => setRailOpen((open) => !open)}
      />

      <div className="sr-body" data-screen={screen}>
        {screen === "ask" ? (
          <>
            <ClearanceRail
              user={user}
              summary={access.summary}
              error={access.error}
              citedIds={citedIds}
              open={railOpen}
            />
            {railOpen ? <div className="sr-rail-scrim" onClick={() => setRailOpen(false)} /> : null}
            <AskScreen
              user={user}
              entries={chat.entries}
              draft={chat.draft}
              pending={chat.pending}
              searchable={access.summary?.searchable_count ?? null}
              suggestions={suggestionsFor(user.role)}
              hot={hot}
              departmentOf={departmentOf}
              onDraft={chat.setDraft}
              onAsk={(question) => void chat.ask(question)}
              onRetry={chat.retry}
              onHot={setHot}
            />
            <aside className="sr-sources-panel" aria-label="Sources">
              <h2 className="sr-section-title">Sources</h2>
              {sourceEntry?.response ? (
                <SourceList
                  citations={sourceEntry.response.citations}
                  entryId={sourceEntry.id}
                  hot={hot}
                  onHot={setHot}
                  departmentOf={departmentOf}
                />
              ) : (
                <p className="sr-sources-empty">The documents behind an answer appear here, with where in each one.</p>
              )}
            </aside>
          </>
        ) : !isAdmin ? (
          <AdminGate
            screen={screen === "evals" ? "evals" : "documents"}
            user={user}
            admins={ADMINS}
            onUser={switchUser}
            onAsk={() => goTo("ask")}
          />
        ) : screen === "evals" ? (
          <EvalsScreen
            key={user.email}
            report={evals.report}
            error={evals.error}
            loading={evals.loading}
            refreshing={evals.refreshing}
            onRefresh={evals.refresh}
          />
        ) : screen === "documents" ? (
          <DocumentsScreen
            key={`${user.email}-${focusDocumentId ?? "list"}`}
            email={user.email}
            documents={admin.documents}
            options={admin.options}
            ingestion={admin.ingestion}
            loaded={admin.loaded}
            loadError={admin.loadError}
            initialSelectedId={focusDocumentId}
            onRefresh={admin.refresh}
            onAdd={() => goTo("add")}
            onToast={showToast}
          />
        ) : (
          <AddDocumentScreen
            key={user.email}
            user={user}
            documents={admin.documents}
            options={admin.options}
            loadError={admin.loadError}
            onAdded={() => void admin.refresh()}
            onOpen={openDocument}
            onToast={showToast}
          />
        )}
      </div>

      {toast ? (
        <div className="sr-toast" role="status" key={toast.id} data-tone={toast.tone}>
          {toast.tone === "error" ? (
            <CircleAlert size={15} aria-hidden="true" />
          ) : (
            <Check size={15} aria-hidden="true" />
          )}
          {toast.text}
        </div>
      ) : null}
    </div>
  );
}

export default App;
