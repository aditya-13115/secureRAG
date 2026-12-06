import { Check, CircleAlert, Lock, SearchX, ShieldAlert } from "lucide-react";

import type { EvalPair } from "../../types";

interface VerdictIconProps {
  pair: Pick<EvalPair, "verdict" | "expected">;
  size: number;
}

/** Each verdict pairs its colour with an icon, so colour never carries it alone. */
export function VerdictIcon({ pair, size }: VerdictIconProps) {
  const props = { size, strokeWidth: 2.25, "aria-hidden": true } as const;

  if (pair.verdict === "correct") return <Check {...props} />;
  if (pair.verdict === "leak") return <ShieldAlert {...props} />;
  if (pair.verdict === "refused") return pair.expected === "no_answer" ? <SearchX {...props} /> : <Lock {...props} />;
  return <CircleAlert {...props} />;
}
