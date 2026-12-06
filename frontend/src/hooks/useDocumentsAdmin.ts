import { useCallback, useEffect, useRef, useState } from "react";

import { getIngestionStatus, getPolicyOptions, listAdminDocuments } from "../lib/api";
import type { AdminDocument, IngestionStatus, PolicyOptions } from "../types";

const POLL_INTERVAL_MS = 2500;

/**
 * Document list, policy options and indexer status for the admin screens,
 * polled every 2.5 s while `active`. Refreshes never overlap: one requested
 * during a refresh runs right after it instead of being lost.
 */
export function useDocumentsAdmin(email: string, active: boolean) {
  const [documents, setDocuments] = useState<AdminDocument[]>([]);
  const [options, setOptions] = useState<PolicyOptions | null>(null);
  const [ingestion, setIngestion] = useState<IngestionStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const emailRef = useRef(email);
  const optionsRef = useRef<PolicyOptions | null>(null);
  const refreshingRef = useRef(false);
  const queuedRef = useRef(false);

  const refresh = useCallback(async () => {
    if (refreshingRef.current) {
      queuedRef.current = true;
      return;
    }

    refreshingRef.current = true;

    do {
      queuedRef.current = false;
      const requestEmail = email;

      try {
        const [nextDocuments, nextOptions, nextIngestion] = await Promise.all([
          listAdminDocuments(requestEmail),
          optionsRef.current ? Promise.resolve(optionsRef.current) : getPolicyOptions(requestEmail),
          getIngestionStatus(requestEmail),
        ]);

        // The identity changed while this was in flight.
        if (emailRef.current !== requestEmail) continue;

        setDocuments(nextDocuments);
        if (!optionsRef.current) {
          optionsRef.current = nextOptions;
          setOptions(nextOptions);
        }
        setIngestion(nextIngestion);
        setLoadError(null);
        setLoaded(true);
      } catch (err) {
        if (emailRef.current === requestEmail) {
          setLoadError(err instanceof Error ? err.message : "Couldn't load documents.");
        }
      }
    } while (queuedRef.current);

    refreshingRef.current = false;
  }, [email]);

  useEffect(() => {
    emailRef.current = email;
    // Another identity may see other options; fetch them again.
    optionsRef.current = null;

    if (!active) return;

    void refresh();
    const timer = window.setInterval(() => {
      // Don't poll a tab nobody is looking at.
      if (!document.hidden) void refresh();
    }, POLL_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [active, email, refresh]);

  return { documents, options, ingestion, loadError, loaded, refresh };
}
