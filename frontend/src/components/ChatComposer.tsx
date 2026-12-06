import type {
  FormEvent,
  KeyboardEvent,
} from "react";

import {
  ArrowUp,
  LoaderCircle,
} from "lucide-react";

// Matches ChatRequest.query max_length in app/schemas/chat.py.
const MAX_QUERY_LENGTH = 4000;

interface ChatComposerProps {
  id: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
}

export function ChatComposer({
  id,
  value,
  disabled,
  onChange,
  onSubmit,
}: ChatComposerProps) {
  function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!disabled) {
      onSubmit();
    }
  }

  function handleKeyDown(
    event: KeyboardEvent<HTMLTextAreaElement>
  ) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      // Enter that confirms an IME composition must not send.
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();

      if (!disabled) {
        onSubmit();
      }
    }
  }

  return (
    <>
      <form className="sr-composer" onSubmit={handleSubmit}>
        <label className="sr-visually-hidden" htmlFor={id}>
          Question
        </label>
        <textarea
          id={id}
          rows={1}
          value={value}
          maxLength={MAX_QUERY_LENGTH}
          placeholder="Ask about policies, numbers or plans"
          onChange={(event) =>
            onChange(event.target.value)
          }
          onKeyDown={handleKeyDown}
        />

        <button
          type="submit"
          className="sr-btn sr-btn-primary"
          disabled={disabled || !value.trim()}
        >
          {disabled ? (
            <LoaderCircle className="sr-spin" size={15} aria-hidden="true" />
          ) : (
            <ArrowUp size={15} aria-hidden="true" />
          )}
          Ask
        </button>
      </form>

      <div className="sr-composer-hint">
        <span className="sr-hint-keys">
          Enter to ask, Shift + Enter for a new line
        </span>
        {value.length > MAX_QUERY_LENGTH - 500 ? (
          <span>
            {value.length} / {MAX_QUERY_LENGTH} characters
          </span>
        ) : null}
      </div>
    </>
  );
}
