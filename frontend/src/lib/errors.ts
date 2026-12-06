/**
 * Turn a FastAPI `detail` value into readable text.
 *
 * Validation errors (422) arrive as a list of `{ loc, msg }` objects; showing
 * them raw would print "[object Object]".
 */
export function describeErrorDetail(detail: unknown): string | null {
  if (typeof detail === "string") {
    return detail.trim() || null;
  }

  if (!Array.isArray(detail)) {
    return null;
  }

  const parts = detail
    .map((item: unknown) => {
      if (typeof item === "string") {
        return item;
      }

      if (!item || typeof item !== "object") {
        return null;
      }

      const record = item as { loc?: unknown; msg?: unknown };
      const message =
        typeof record.msg === "string"
          ? record.msg.replace(/^Value error,\s*/, "")
          : null;

      if (!message) {
        return null;
      }

      const field = Array.isArray(record.loc)
        ? record.loc
            .filter((part) => part !== "body")
            .map(String)
            .join(".")
        : "";

      return field ? `${field}: ${message}` : message;
    })
    .filter((part): part is string => Boolean(part));

  return parts.length > 0 ? parts.join("; ") : null;
}

export function describeErrorBody(status: number, body: string): string {
  let detail: string | null = null;

  try {
    detail = describeErrorDetail(
      (JSON.parse(body) as { detail?: unknown })?.detail,
    );
  } catch {
    // Not JSON (for example a proxy's HTML error page).
  }

  if (detail) {
    return detail;
  }

  if (status === 401) {
    return "This identity is not recognised by the server.";
  }

  if (status === 403) {
    return "This identity is not allowed to do that.";
  }

  if (status >= 500) {
    return `The server failed to answer (HTTP ${status}). Check the backend logs.`;
  }

  return `The request was rejected (HTTP ${status}).`;
}

/** The server's "sign in first" reply (app/auth/session.py), as opposed to a wrong identity. */
export function isLoginRequired(status: number, body: string): boolean {
  if (status !== 401) return false;

  try {
    return (JSON.parse(body) as { code?: unknown })?.code === "login_required";
  } catch {
    return false;
  }
}
