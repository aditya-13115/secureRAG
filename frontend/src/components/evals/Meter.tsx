interface MeterProps {
  /** 0-1; null draws an empty track. */
  value: number | null;
  /** The app's own method: accent. Comparisons: muted. */
  emphasis?: boolean;
}

/** A thin bar beside a printed figure; decorative, so hidden from screen readers. */
export function Meter({ value, emphasis = false }: MeterProps) {
  const width = value === null ? 0 : Math.max(0, Math.min(1, value)) * 100;

  return (
    <span className="sr-meter" data-emphasis={emphasis} aria-hidden="true">
      <span className="sr-meter-fill" style={{ width: `${width}%` }} />
    </span>
  );
}
