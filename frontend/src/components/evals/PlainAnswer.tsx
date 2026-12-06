import { Fragment, type ReactNode } from "react";

const TOKEN = /(\*\*[^*]+\*\*|\[S\d+\])/g;

function inline(line: string): ReactNode[] {
  return line
    .split(TOKEN)
    .filter(Boolean)
    .map((part, index) => {
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        return <strong key={index}>{part.slice(2, -2)}</strong>;
      }
      if (/^\[S\d+\]$/.test(part)) {
        return (
          <span key={index} className="sr-eval-marker">
            {part.slice(1, -1)}
          </span>
        );
      }
      return <Fragment key={index}>{part}</Fragment>;
    });
}

/**
 * A saved eval answer: paragraphs, "- " lists and **bold**. Source markers
 * stay visible as plain labels (S1) so they can be matched to the citations
 * listed beside the answer.
 */
export function PlainAnswer({ text }: { text: string }) {
  const blocks = text.trim().split(/\n\s*\n/);

  return (
    <div className="sr-eval-answer">
      {blocks.map((block, index) => {
        const lines = block.split("\n").filter((line) => line.trim());
        if (lines.length > 0 && lines.every((line) => /^\s*[-*•]\s+/.test(line))) {
          return (
            <ul key={index}>
              {lines.map((line, item) => (
                <li key={item}>{inline(line.replace(/^\s*[-*•]\s+/, ""))}</li>
              ))}
            </ul>
          );
        }
        return <p key={index}>{inline(lines.join(" "))}</p>;
      })}
    </div>
  );
}
