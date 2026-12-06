import type {
  AccessPreview,
  AccessSummary,
  AdminDocument,
  ChatRequest,
  ChatResponse,
  DocumentDetail,
  EvalsReport,
  IngestionStatus,
  PolicyOptions,
  SessionStatus,
} from "../types";

import { describeErrorBody, isLoginRequired } from "./errors";
import type { PolicyPayload } from "./policy";

export type { PolicyPayload } from "./policy";

// In development the API runs beside Vite on port 8000 (same host, so the
// sign-in cookie is sent). A production build is served by the API itself,
// so it calls its own origin.
const API_URL =
  import.meta.env.VITE_API_URL ??
  (import.meta.env.DEV ? `${window.location.protocol}//${window.location.hostname}:8000` : "");

/** Fired when the server answers "sign in first", e.g. after the session expired. */
export const SIGNED_OUT_EVENT = "securerag:signed-out";

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(`${API_URL}${path}`, {
      ...init,
      // Carries the HttpOnly session cookie, also to a separate dev API origin.
      credentials: "include",
    });
  } catch (error) {
    // Let callers recognise their own cancellations.
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }

    throw new Error(
      API_URL
        ? `Can't reach the SecureRAG API at ${API_URL}. Check that the backend is running.`
        : "Can't reach SecureRAG. Check your connection and try again.",
    );
  }
}

async function failure(response: Response): Promise<Error> {
  let body = "";

  try {
    body = await response.text();
  } catch {
    // Keep the status-based message below.
  }

  if (isLoginRequired(response.status, body)) {
    window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
  }

  return new Error(describeErrorBody(response.status, body));
}

async function requestJson<T>(
  email: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await send(path, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      "X-User-Email": email,
    },
  });

  if (!response.ok) {
    throw await failure(response);
  }

  return response.json() as Promise<T>;
}

export async function getSession(signal?: AbortSignal): Promise<SessionStatus> {
  const response = await send("/api/auth/session", { signal });

  if (!response.ok) {
    throw await failure(response);
  }

  return response.json() as Promise<SessionStatus>;
}

export async function signIn(password: string): Promise<void> {
  const response = await send("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });

  if (!response.ok) {
    throw await failure(response);
  }
}

export async function signOut(): Promise<void> {
  const response = await send("/api/auth/logout", { method: "POST" });

  if (!response.ok) {
    throw await failure(response);
  }
}

export async function sendChatMessage(
  email: string,
  request: ChatRequest,
  signal?: AbortSignal,
): Promise<ChatResponse> {
  return requestJson<ChatResponse>(
    email,
    "/api/chat",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request),
      signal,
    },
  );
}

export async function listAdminDocuments(
  email: string,
  status?: string,
): Promise<AdminDocument[]> {
  const query = status
    ? `?status=${encodeURIComponent(status)}`
    : "";

  return requestJson<AdminDocument[]>(
    email,
    `/api/documents${query}`,
  );
}

export async function getPolicyOptions(
  email: string,
): Promise<PolicyOptions> {
  return requestJson<PolicyOptions>(
    email,
    "/api/documents/policy-options",
  );
}

export async function getDocumentDetail(
  email: string,
  documentId: number,
  signal?: AbortSignal,
): Promise<DocumentDetail> {
  return requestJson<DocumentDetail>(
    email,
    `/api/documents/${documentId}`,
    { signal },
  );
}

export async function updateDocumentPolicy(
  email: string,
  documentId: number,
  payload: PolicyPayload,
): Promise<DocumentDetail> {
  return requestJson<DocumentDetail>(
    email,
    `/api/documents/${documentId}/policy`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    },
  );
}

export async function uploadDocument(
  email: string,
  category: string,
  file: File,
): Promise<{ document: DocumentDetail; ingestion_queued: boolean }> {
  const form = new FormData();
  form.append("category", category);
  form.append("file", file);

  return requestJson<{ document: DocumentDetail; ingestion_queued: boolean }>(
    email,
    "/api/documents/upload",
    {
      method: "POST",
      body: form,
    },
  );
}

export async function deleteDocument(
  email: string,
  documentId: number,
): Promise<{
  document_id: number;
  status: string;
  file_removed: boolean;
  index_cleanup_queued: boolean;
}> {
  return requestJson(
    email,
    `/api/documents/${documentId}`,
    { method: "DELETE" },
  );
}

export async function reindexDocument(
  email: string,
  documentId: number,
): Promise<DocumentDetail> {
  return requestJson<DocumentDetail>(
    email,
    `/api/documents/${documentId}/reindex`,
    { method: "POST" },
  );
}

export async function getIngestionStatus(
  email: string,
): Promise<IngestionStatus> {
  return requestJson<IngestionStatus>(
    email,
    "/api/documents/ingestion/status",
  );
}

export async function getAccessSummary(
  email: string,
  signal?: AbortSignal,
): Promise<AccessSummary> {
  return requestJson<AccessSummary>(
    email,
    "/api/access/summary",
    { signal },
  );
}

/** The newest saved eval runs. Reads files only; never starts a run. */
export async function getLatestEvals(
  email: string,
  signal?: AbortSignal,
): Promise<EvalsReport> {
  return requestJson<EvalsReport>(
    email,
    "/api/evals/latest",
    { signal },
  );
}

export async function previewAccess(
  email: string,
  payload: PolicyPayload,
  signal?: AbortSignal,
): Promise<AccessPreview> {
  return requestJson<AccessPreview>(
    email,
    "/api/documents/access-preview",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal,
    },
  );
}
