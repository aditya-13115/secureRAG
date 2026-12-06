/**
 * Parse an API timestamp.
 *
 * SQLite drops the time zone, so the backend sends UTC values such as
 * "2026-09-22T05:25:17.700498" without a "Z". `new Date()` would read those as
 * local time (5h30m off in IST), so zone-less values are treated as UTC.
 */
export function parseApiTimestamp(value: string): Date | null {
  const trimmed = value.trim();

  if (!trimmed) {
    return null;
  }

  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  // Keep milliseconds only; some engines reject microsecond fractions.
  const normalised = trimmed
    .replace(" ", "T")
    .replace(/(\.\d{3})\d+/, "$1");
  const parsed = new Date(hasZone ? normalised : `${normalised}Z`);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatTimestamp(value: string | null | undefined): string {
  if (!value) {
    return "—";
  }

  return parseApiTimestamp(value)?.toLocaleString() ?? value;
}

export function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

const WHEN = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const DAY = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
});

const DAY_YEAR = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** "6 Dec 2026, 10:42" in the viewer's time zone. */
export function formatWhen(value: string | null | undefined): string {
  if (!value) return "—";
  const date = parseApiTimestamp(value);
  return date ? WHEN.format(date) : value;
}

/** "6 Dec", or "6 Dec 2025" outside the current year. */
export function formatDay(value: string | null | undefined, now = new Date()): string {
  if (!value) return "—";
  const date = parseApiTimestamp(value);
  if (!date) return value;
  return date.getFullYear() === now.getFullYear() ? DAY.format(date) : DAY_YEAR.format(date);
}

/** "just now", "5 min ago", "3 h ago", then the day. */
export function formatAgo(value: string | null | undefined, now = new Date()): string {
  if (!value) return "—";
  const date = parseApiTimestamp(value);
  if (!date) return value;
  const seconds = Math.max(0, (now.getTime() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return formatDay(value, now);
}
