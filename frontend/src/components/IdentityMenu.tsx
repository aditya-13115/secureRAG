import { Check, ChevronDown, LogOut } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import type { DemoUser } from "../types";
import { roleLabel } from "../lib/labels";

interface IdentityMenuProps {
  users: DemoUser[];
  current: DemoUser;
  onSelect: (user: DemoUser) => void;
  /** Adds "Sign out" under the list when the app is behind the shared password. */
  onSignOut?: () => void;
}

/** Listbox for switching the demo identity: arrows, Home/End, Enter/Space, Escape. */
export function IdentityMenu({ users, current, onSelect, onSignOut }: IdentityMenuProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const signOutRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    listRef.current?.focus();
    const closeOnOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    return () => document.removeEventListener("pointerdown", closeOnOutside);
  }, [open]);

  const openMenu = () => {
    setActive(Math.max(0, users.findIndex((user) => user.id === current.id)));
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const choose = (user: DemoUser) => {
    close();
    if (user.id !== current.id) onSelect(user);
  };

  const onListKey = (event: KeyboardEvent<HTMLUListElement>) => {
    const last = users.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: Math.min(active + 1, last),
      ArrowUp: Math.max(active - 1, 0),
      Home: 0,
      End: last,
    };

    if (event.key in moves) {
      event.preventDefault();
      setActive(moves[event.key]);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(users[active]);
    } else if (event.key === "Tab" && !event.shiftKey && signOutRef.current) {
      // Tab moves from the list to "Sign out", the menu's only other control.
      event.preventDefault();
      signOutRef.current.focus();
    } else if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      close();
    }
  };

  const onSignOutKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Tab" && event.shiftKey) {
      event.preventDefault();
      listRef.current?.focus();
    } else if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      close();
    }
  };

  return (
    <div className="sr-identity" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="sr-identity-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`Asking as ${current.name}, ${roleLabel(current.role)}. Switch identity`}
        onClick={() => (open ? close() : openMenu())}
      >
        <span className="sr-avatar">{current.accent}</span>
        <span className="sr-identity-text">
          <span className="sr-identity-name">{current.name}</span>
          <span className="sr-identity-role">{roleLabel(current.role)}</span>
        </span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>

      {open ? (
        <div className="sr-popover">
          <div className="sr-popover-title" id={`${listId}-title`}>
            Ask as a demo identity
          </div>
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            tabIndex={-1}
            aria-labelledby={`${listId}-title`}
            aria-activedescendant={`${listId}-${active}`}
            onKeyDown={onListKey}
            style={{ margin: 0, padding: 0, listStyle: "none", outline: "none" }}
          >
            {users.map((user, index) => (
              <li
                key={user.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={user.id === current.id}
                className="sr-option"
                data-active={index === active}
                onPointerEnter={() => setActive(index)}
                onClick={() => choose(user)}
              >
                <span className="sr-avatar">{user.accent}</span>
                <span className="sr-option-text">
                  <span className="sr-option-name">{user.name}</span>
                  <span className="sr-option-role">
                    {roleLabel(user.role)}, {user.department}
                  </span>
                </span>
                <Check className="sr-option-check" size={16} aria-hidden="true" />
              </li>
            ))}
          </ul>
          {onSignOut ? (
            <div className="sr-popover-foot">
              <button
                ref={signOutRef}
                type="button"
                className="sr-popover-action"
                onKeyDown={onSignOutKey}
                onClick={() => {
                  close();
                  onSignOut();
                }}
              >
                <LogOut size={15} aria-hidden="true" />
                Sign out
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
