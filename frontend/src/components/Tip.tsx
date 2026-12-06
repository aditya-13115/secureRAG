import { Info } from "lucide-react";
import { useId, useState } from "react";

interface TipProps {
  label: string;
  children: string;
  align?: "start" | "end";
}

/** Info tip that opens on hover, keyboard focus and tap. */
export function Tip({ label, children, align = "start" }: TipProps) {
  const [open, setOpen] = useState(false);
  const id = useId();

  return (
    <span
      className="sr-tip"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="sr-tip-btn"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setOpen((value) => !value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpen(false);
        }}
      >
        <Info size={14} aria-hidden="true" />
      </button>
      {open ? (
        <span id={id} role="tooltip" className="sr-tip-body" data-align={align}>
          {children}
        </span>
      ) : null}
    </span>
  );
}
