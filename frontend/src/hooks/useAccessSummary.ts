import { useEffect, useState } from "react";

import { getAccessSummary } from "../lib/api";
import type { AccessSummary } from "../types";

interface State {
  email: string;
  summary: AccessSummary | null;
  error: string | null;
}

/**
 * What the identity can search. Refetched whenever it becomes active again
 * (e.g. back on the Ask screen after changing a document's access).
 */
export function useAccessSummary(email: string, active: boolean) {
  const [state, setState] = useState<State>({ email, summary: null, error: null });

  useEffect(() => {
    if (!active) return;

    const controller = new AbortController();

    getAccessSummary(email, controller.signal)
      .then((summary) => setState({ email, summary, error: null }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState((current) => ({
          email,
          summary: current.email === email ? current.summary : null,
          error: err instanceof Error ? err.message : "Couldn't load what you can search.",
        }));
      });

    return () => controller.abort();
  }, [email, active]);

  // Never show one identity's shelf while the next identity's loads.
  const current = state.email === email ? state : { summary: null, error: null };

  return {
    summary: current.summary,
    error: current.error,
    loading: current.summary === null && current.error === null,
  };
}
