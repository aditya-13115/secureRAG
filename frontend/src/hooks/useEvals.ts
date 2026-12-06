import { useCallback, useEffect, useState } from "react";

import { getLatestEvals } from "../lib/api";
import type { EvalsReport } from "../types";

interface State {
  email: string;
  report: EvalsReport | null;
  error: string | null;
}

/**
 * The newest saved eval runs, loaded when the Evals screen opens and again
 * on refresh (a run started from the terminal may have finished since).
 */
export function useEvals(email: string, active: boolean) {
  const [state, setState] = useState<State>({ email, report: null, error: null });
  const [stamp, setStamp] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!active) return;

    const controller = new AbortController();

    getLatestEvals(email, controller.signal)
      .then((report) => setState({ email, report, error: null }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState((current) => ({
          email,
          // Keep the last report on a failed refresh, but never another identity's.
          report: current.email === email ? current.report : null,
          error: err instanceof Error ? err.message : "Couldn't load the eval results.",
        }));
      })
      .finally(() => {
        if (!controller.signal.aborted) setRefreshing(false);
      });

    return () => controller.abort();
  }, [email, active, stamp]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    setStamp((value) => value + 1);
  }, []);

  const current = state.email === email ? state : { report: null, error: null };

  return {
    report: current.report,
    error: current.error,
    loading: current.report === null && current.error === null,
    refreshing,
    refresh,
  };
}
