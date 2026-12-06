import { useCallback, useEffect, useState } from "react";

import { getDocumentDetail } from "../lib/api";
import type { DocumentDetail } from "../types";

interface State {
  key: string;
  detail: DocumentDetail | null;
  error: string | null;
}

/**
 * Detail for one document. `stamp` (its status and updated time from the
 * polled list) makes it refetch when the document changes elsewhere.
 * Responses for a previous document or identity are ignored.
 */
export function useDocumentDetail(email: string, id: number | null, stamp: string) {
  const key = id === null ? null : `${email}|${id}`;
  const [state, setState] = useState<State | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (id === null || key === null) return;

    const controller = new AbortController();

    getDocumentDetail(email, id, controller.signal)
      .then((detail) => setState({ key, detail, error: null }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState((current) => ({
          key,
          // Keep showing what we had for this document; just report the failure.
          detail: current?.key === key ? current.detail : null,
          error: err instanceof Error ? err.message : "Couldn't load this document.",
        }));
      });

    return () => controller.abort();
  }, [email, id, key, stamp, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  /** Use a detail the server already returned (after a save) without refetching. */
  const replace = useCallback(
    (detail: DocumentDetail) => {
      if (key) setState({ key, detail, error: null });
    },
    [key],
  );

  const current = state && state.key === key ? state : null;

  return {
    detail: current?.detail ?? null,
    error: current?.error ?? null,
    reload,
    replace,
  };
}
