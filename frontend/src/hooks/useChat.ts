import { useCallback, useEffect, useRef, useState } from "react";

import { sendChatMessage } from "../lib/api";
import type { ChatResponse } from "../types";

export interface ChatEntry {
  id: string;
  question: string;
  status: "pending" | "done" | "error";
  response: ChatResponse | null;
  error: string | null;
  seconds: number;
}

/**
 * One identity's conversation. Only one question is in flight at a time;
 * `reset()` aborts it, so an answer can never land in another identity's
 * conversation.
 */
export function useChat(email: string) {
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [draft, setDraft] = useState("");
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      inFlight.current?.abort();
    };
  }, []);

  const update = (id: string, patch: Partial<ChatEntry>) =>
    setEntries((current) => current.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)));

  const ask = useCallback(
    async (text: string) => {
      const question = text.trim();
      if (!question || inFlight.current) return;

      const id = crypto.randomUUID();
      const controller = new AbortController();
      const started = performance.now();
      inFlight.current = controller;

      setEntries((current) => [
        ...current,
        { id, question, status: "pending", response: null, error: null, seconds: 0 },
      ]);
      setDraft("");

      try {
        const response = await sendChatMessage(email, { query: question, top_k: 8 }, controller.signal);
        if (controller.signal.aborted) return;
        update(id, { status: "done", response, seconds: (performance.now() - started) / 1000 });
      } catch (err) {
        if (controller.signal.aborted) return;
        update(id, { status: "error", error: err instanceof Error ? err.message : "Something went wrong." });
        // Give the question back so it can be edited and sent again,
        // unless a new draft has been typed meanwhile.
        setDraft((current) => current || question);
      } finally {
        if (inFlight.current === controller) inFlight.current = null;
      }
    },
    [email],
  );

  const retry = useCallback(
    (entry: ChatEntry) => {
      setEntries((current) => current.filter((item) => item.id !== entry.id));
      void ask(entry.question);
    },
    [ask],
  );

  const reset = useCallback(() => {
    inFlight.current?.abort();
    inFlight.current = null;
    setEntries([]);
    setDraft("");
  }, []);

  return {
    entries,
    draft,
    setDraft,
    pending: entries.some((entry) => entry.status === "pending"),
    ask,
    retry,
    reset,
  };
}
