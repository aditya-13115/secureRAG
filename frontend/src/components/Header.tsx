import { FilePlus, FlaskConical, Library, MessageSquareText, PanelLeft, SquarePen, type LucideIcon } from "lucide-react";

import type { DemoUser } from "../types";
import { BrandMark } from "./BrandMark";
import { IdentityMenu } from "./IdentityMenu";

export type Screen = "ask" | "documents" | "add" | "evals";

const NAV: Array<{ id: Screen; label: string; icon: LucideIcon }> = [
  { id: "ask", label: "Ask", icon: MessageSquareText },
  { id: "documents", label: "Documents", icon: Library },
  { id: "add", label: "Add document", icon: FilePlus },
  { id: "evals", label: "Evals", icon: FlaskConical },
];

interface HeaderProps {
  user: DemoUser;
  users: DemoUser[];
  screen: Screen;
  canClear: boolean;
  railOpen: boolean;
  onScreen: (screen: Screen) => void;
  onUser: (user: DemoUser) => void;
  /** Only when the app is behind the shared password. */
  onSignOut?: () => void;
  onClear: () => void;
  onToggleRail: () => void;
}

export function Header({
  user,
  users,
  screen,
  canClear,
  railOpen,
  onScreen,
  onUser,
  onSignOut,
  onClear,
  onToggleRail,
}: HeaderProps) {
  return (
    <header className="sr-header">
      {screen === "ask" ? (
        <button
          type="button"
          className="sr-icon-btn sr-rail-toggle"
          aria-label="What you can search"
          aria-expanded={railOpen}
          onClick={onToggleRail}
        >
          <PanelLeft size={18} aria-hidden="true" />
        </button>
      ) : null}

      <div className="sr-brand">
        <BrandMark />
        <span className="sr-brand-name">SecureRAG</span>
        <span className="sr-brand-org">Monk-E</span>
      </div>

      <nav className="sr-nav" aria-label="Sections">
        {NAV.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className="sr-nav-item"
            aria-current={screen === id ? "page" : undefined}
            aria-label={label}
            title={label}
            onClick={() => onScreen(id)}
          >
            <Icon className="sr-nav-icon" size={16} aria-hidden="true" />
            <span className="sr-nav-label">{label}</span>
          </button>
        ))}
      </nav>

      <div className="sr-header-end">
        {screen === "ask" && canClear ? (
          <button
            type="button"
            className="sr-icon-btn"
            aria-label="New conversation"
            title="New conversation"
            onClick={onClear}
          >
            <SquarePen size={17} aria-hidden="true" />
          </button>
        ) : null}
        <IdentityMenu users={users} current={user} onSelect={onUser} onSignOut={onSignOut} />
      </div>
    </header>
  );
}
