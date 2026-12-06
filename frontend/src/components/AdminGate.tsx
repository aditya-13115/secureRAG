import { LockKeyhole } from "lucide-react";

import type { DemoUser } from "../types";
import { roleLabel } from "../lib/labels";

interface AdminGateProps {
  /** Which leadership screen was asked for; sets the explanation. */
  screen: "documents" | "evals";
  user: DemoUser;
  admins: DemoUser[];
  onUser: (user: DemoUser) => void;
  onAsk: () => void;
}

const COPY = {
  documents: {
    title: "Documents are managed by leadership",
    body: (first: string) =>
      `The CEO, CTO and co-founder add documents and decide who can read them. ${first} can ask questions but can't change access.`,
  },
  evals: {
    title: "Evals are for leadership",
    body: (first: string) =>
      `Saved eval answers quote documents from every department, so only the CEO, CTO and co-founder can open them. ${first} can still ask questions.`,
  },
};

/** Shown on the leadership screens to identities that can't open them. */
export function AdminGate({ screen, user, admins, onUser, onAsk }: AdminGateProps) {
  const copy = COPY[screen];

  return (
    <div className="sr-docs">
      <div className="sr-gate">
        <LockKeyhole size={22} aria-hidden="true" />
        <h1 className="sr-h1">{copy.title}</h1>
        <p>{copy.body(user.name.split(" ")[0])}</p>
        <div className="sr-gate-actions">
          {admins.length > 0 ? (
            <button type="button" className="sr-btn sr-btn-primary" onClick={() => onUser(admins[0])}>
              Switch to {admins[0].name}, {roleLabel(admins[0].role)}
            </button>
          ) : null}
          <button type="button" className="sr-btn sr-btn-quiet" onClick={onAsk}>
            Back to Ask
          </button>
        </div>
      </div>
    </div>
  );
}
