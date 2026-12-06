import { LoaderCircle } from "lucide-react";
import { useEffect, useId, useRef, type KeyboardEvent } from "react";

interface ConfirmDialogProps {
  title: string;
  body: string[];
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Themed confirmation for destructive actions. Focus starts on Cancel and stays inside. */
export function ConfirmDialog({ title, body, confirmLabel, busy = false, onConfirm, onCancel }: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      if (!busy) onCancel();
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      const next = document.activeElement === cancelRef.current ? confirmRef.current : cancelRef.current;
      next?.focus();
    }
  };

  return (
    <div className="sr-scrim" onPointerDown={(event) => event.target === event.currentTarget && !busy && onCancel()}>
      <div className="sr-dialog" role="alertdialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown}>
        <h2 id={titleId}>{title}</h2>
        {body.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <div className="sr-dialog-actions">
          <button ref={cancelRef} type="button" className="sr-btn sr-btn-quiet" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
          <button ref={confirmRef} type="button" className="sr-btn sr-btn-danger" disabled={busy} onClick={onConfirm}>
            {busy ? <LoaderCircle className="sr-spin" size={14} aria-hidden="true" /> : null}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
