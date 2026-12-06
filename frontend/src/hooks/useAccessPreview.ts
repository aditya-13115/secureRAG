import { useEffect, useState } from "react";

import { previewAccess } from "../lib/api";
import type { PolicyPayload } from "../lib/policy";
import type { AccessPreview } from "../types";

interface Result {
  key: string;
  preview: AccessPreview | null;
  error: string | null;
}

/**
 * Who could read a document under a draft policy, asked from the server so
 * it uses the same rule as search. Waits 200 ms after the last change and
 * cancels superseded requests. Pass null while the draft is incomplete.
 */
export function useAccessPreview(email: string, payload: PolicyPayload | null) {
  const key = payload ? JSON.stringify(payload) : null;
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!key) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      previewAccess(email, JSON.parse(key) as PolicyPayload, controller.signal)
        .then((preview) => setResult({ key, preview, error: null }))
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setResult({ key, preview: null, error: err instanceof Error ? err.message : "Couldn't check access." });
        });
    }, 200);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [email, key]);

  const current = result && result.key === key ? result : null;
  const loading = key !== null && current === null;

  return {
    // While the next answer loads, keep showing the last list (marked stale)
    // instead of flashing a placeholder on every click.
    preview: current?.preview ?? (loading ? result?.preview ?? null : null),
    stale: loading && Boolean(result?.preview),
    error: current?.error ?? null,
    loading,
  };
}
