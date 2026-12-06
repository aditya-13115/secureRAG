import { CircleAlert, Eye, EyeOff, LoaderCircle, RotateCcw } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";

import { signIn } from "../lib/api";
import { BrandMark } from "./BrandMark";

// Long enough for the lock on the mark to open before the app replaces it.
const UNLOCK_MS = 420;

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function SignInFrame({ unlocking = false, children }: { unlocking?: boolean; children: ReactNode }) {
  return (
    <div className="sr-app sr-app-signin">
      <main className="sr-signin" data-unlocking={unlocking}>
        <div className="sr-signin-brand">
          <BrandMark />
          <span className="sr-brand-name">SecureRAG</span>
          <span className="sr-brand-org">Monk-E</span>
        </div>
        {children}
      </main>
    </div>
  );
}

interface SignInScreenProps {
  /** The previous session ended (expired, or the password changed). */
  expired: boolean;
  onSignedIn: () => void;
}

/** The shared app password. Who you ask as is still picked inside the app. */
export function SignInScreen({ expired, onSignedIn }: SignInScreenProps) {
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const inputId = useId();

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!unlocking) return;
    const timer = window.setTimeout(onSignedIn, UNLOCK_MS);
    return () => window.clearTimeout(timer);
  }, [unlocking, onSignedIn]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending || unlocking) return;

    if (!password) {
      setError("Enter the password.");
      inputRef.current?.focus();
      return;
    }

    setPending(true);
    setError(null);

    try {
      await signIn(password);
    } catch (problem) {
      setPending(false);
      setError(problem instanceof Error ? problem.message : String(problem));
      inputRef.current?.select();
      return;
    }

    setPending(false);
    if (prefersReducedMotion()) onSignedIn();
    else setUnlocking(true);
  };

  return (
    <SignInFrame unlocking={unlocking}>
      <h1 className="sr-signin-title">Sign in</h1>
      <p className="sr-signin-lead">
        {expired ? "Your session ended. Sign in again to keep going." : "Enter the team password to open SecureRAG."}
      </p>

      <form className="sr-signin-form" onSubmit={(event) => void submit(event)} noValidate>
        {/* Lets password managers file the password under this app. */}
        <input
          type="text"
          name="username"
          autoComplete="username"
          value="SecureRAG"
          readOnly
          tabIndex={-1}
          aria-hidden="true"
          className="sr-visually-hidden"
        />

        <label className="sr-label" htmlFor={inputId}>
          Password
        </label>
        <div className="sr-signin-field" data-invalid={Boolean(error)}>
          <input
            ref={inputRef}
            id={inputId}
            name="password"
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            spellCheck={false}
            value={password}
            // Read-only, not disabled, so focus stays here for a retry.
            readOnly={pending || unlocking}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => {
              setPassword(event.target.value);
              if (error) setError(null);
            }}
          />
          <button
            type="button"
            className="sr-icon-btn sr-signin-reveal"
            aria-label={visible ? "Hide password" : "Show password"}
            aria-pressed={visible}
            onClick={() => {
              setVisible((shown) => !shown);
              inputRef.current?.focus();
            }}
          >
            {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
          </button>
        </div>

        {error ? (
          <p className="sr-signin-error" id={errorId} role="alert">
            <CircleAlert size={15} aria-hidden="true" />
            {error}
          </p>
        ) : null}

        <button type="submit" className="sr-btn sr-btn-primary sr-signin-submit" disabled={pending || unlocking}>
          {pending ? <LoaderCircle className="sr-spin" size={15} aria-hidden="true" /> : null}
          {pending ? "Signing in" : unlocking ? "Signed in" : "Sign in"}
        </button>
      </form>
    </SignInFrame>
  );
}

/** Shown while the first session check is in flight: a blank page, so no form flashes by. */
export function SignInChecking() {
  return (
    <div className="sr-app sr-app-signin" aria-busy="true">
      <span className="sr-visually-hidden">Loading SecureRAG</span>
    </div>
  );
}

/** The session check itself failed, so we can't tell whether sign-in is needed. */
export function SignInUnreachable({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <SignInFrame>
      <h1 className="sr-signin-title">Can't open SecureRAG</h1>
      <div className="sr-alert" role="alert">
        <CircleAlert size={16} aria-hidden="true" />
        <div>{error}</div>
      </div>
      <button type="button" className="sr-btn sr-btn-quiet sr-signin-submit" onClick={onRetry}>
        <RotateCcw size={14} aria-hidden="true" />
        Try again
      </button>
    </SignInFrame>
  );
}
