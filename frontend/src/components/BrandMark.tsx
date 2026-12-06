/** Three document spines on a shelf, the tallest one locked: search reads only what you may open. */
export function BrandMark() {
  return (
    <svg className="sr-brand-mark" viewBox="0 0 26 26" aria-hidden="true">
      <rect x="3" y="7" width="4.5" height="15" rx="1.2" fill="currentColor" opacity="0.55" />
      <rect x="9.5" y="4" width="4.5" height="18" rx="1.2" fill="currentColor" opacity="0.8" />
      <rect x="16" y="9" width="7" height="13" rx="1.6" fill="currentColor" />
      <path
        className="sr-brand-shackle"
        d="M17.9 9V7.4a1.6 1.6 0 0 1 3.2 0V9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect x="3" y="22" width="20" height="1.6" rx="0.8" fill="currentColor" />
    </svg>
  );
}
