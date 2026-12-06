import { useCallback, useEffect, useState } from "react";

import { SIGNED_OUT_EVENT, getSession, signOut as requestSignOut } from "../lib/api";

export type SessionState =
  | { kind: "checking" }
  | { kind: "unreachable"; error: string }
  // The server has no APP_PASSWORD (local development): no sign-in.
  | { kind: "open" }
  | { kind: "signed-out"; expired: boolean }
  | { kind: "signed-in" };

/** Whether this browser may use the app, from GET /api/auth/session. */
export function useSession() {
  const [state, setState] = useState<SessionState>({ kind: "checking" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    getSession(controller.signal).then(
      (status) => {
        if (!status.required) setState({ kind: "open" });
        else if (status.signed_in) setState({ kind: "signed-in" });
        else setState({ kind: "signed-out", expired: false });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ kind: "unreachable", error: error instanceof Error ? error.message : String(error) });
      },
    );

    return () => controller.abort();
  }, [attempt]);

  // Any request answered "sign in first" (session expired, password changed).
  useEffect(() => {
    const onSignedOut = () => setState({ kind: "signed-out", expired: true });
    window.addEventListener(SIGNED_OUT_EVENT, onSignedOut);
    return () => window.removeEventListener(SIGNED_OUT_EVENT, onSignedOut);
  }, []);

  const retry = useCallback(() => {
    setState({ kind: "checking" });
    setAttempt((count) => count + 1);
  }, []);

  const markSignedIn = useCallback(() => setState({ kind: "signed-in" }), []);

  /** Throws if the server can't be reached; the cookie stays until it answers. */
  const signOut = useCallback(async () => {
    await requestSignOut();
    setState({ kind: "signed-out", expired: false });
  }, []);

  return { state, retry, markSignedIn, signOut };
}
