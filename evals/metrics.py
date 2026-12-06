"""Pure scoring helpers shared by the retrieval and end-to-end evals."""

from __future__ import annotations

import re
from collections.abc import Iterable, Sequence
from statistics import mean

# Phrases the service and prompt use when it will not or cannot answer.
REFUSAL_PATTERNS = (
    "don't have access",
    "do not have access",
    "couldn't find enough information",
    "could not find enough information",
    "couldn't find any information",
    "could not find any information",
    "no information about",
    "not able to find",
    "unable to find",
    "does not contain",
    "doesn't contain",
    "do not contain",
    "don't contain",
    "not mentioned in",
    "not available in the",
)


def normalise(text: str) -> str:
    """Lower-case text with digit-group commas removed and ₹ read as INR."""

    text = text.lower()
    text = text.replace("₹", " inr ")
    text = text.replace("’", "'").replace("‘", "'")
    # Hyphen look-alikes: models often write "2026‑09‑30" or "SEV‑1" with
    # U+2011 (non-breaking hyphen), which would never match "2026-09-30".
    text = re.sub("[‐‑‒–—−]", "-", text)
    text = text.replace(" ", " ").replace(" ", " ")
    # 1,500,000 and 15,00,000 (Indian grouping) both become 1500000.
    text = re.sub(r"(?<=\d),(?=\d)", "", text)
    return re.sub(r"\s+", " ", text).strip()


def facts_matched(answer: str, facts: Sequence[Sequence[str]]) -> list[bool]:
    """For each fact group, whether any accepted spelling occurs in the answer."""

    text = normalise(answer)
    return [
        any(normalise(spelling) in text for spelling in group)
        for group in facts
    ]


def is_refusal(answer: str) -> bool:
    text = normalise(answer)
    return any(pattern in text for pattern in REFUSAL_PATTERNS)


def first_relevant_rank(
    ranked_document_ids: Sequence[int | None],
    relevant_ids: set[int],
) -> int | None:
    """1-based rank of the first chunk from a relevant document."""

    for index, document_id in enumerate(ranked_document_ids, start=1):
        if document_id in relevant_ids:
            return index
    return None


def hit_at_k(
    ranked_document_ids: Sequence[int | None],
    relevant_ids: set[int],
    k: int,
) -> bool:
    rank = first_relevant_rank(ranked_document_ids, relevant_ids)
    return rank is not None and rank <= k


def recall_at_k(
    ranked_document_ids: Sequence[int | None],
    relevant_ids: set[int],
    k: int,
) -> float:
    """Share of relevant documents with at least one chunk in the top k."""

    if not relevant_ids:
        raise ValueError("recall is undefined without relevant documents")

    found = {
        document_id
        for document_id in ranked_document_ids[:k]
        if document_id in relevant_ids
    }
    return len(found) / len(relevant_ids)


def reciprocal_rank(
    ranked_document_ids: Sequence[int | None],
    relevant_ids: set[int],
) -> float:
    rank = first_relevant_rank(ranked_document_ids, relevant_ids)
    return 0.0 if rank is None else 1.0 / rank


def count_outside(
    ranked_document_ids: Iterable[int | None],
    allowed_ids: set[int],
) -> int:
    """Chunks whose document is outside the allowed set (leaks)."""

    return sum(
        1 for document_id in ranked_document_ids if document_id not in allowed_ids
    )


def mean_or_none(values: Iterable[float]) -> float | None:
    items = list(values)
    return mean(items) if items else None


def rate(flags: Iterable[bool]) -> float | None:
    items = list(flags)
    return sum(items) / len(items) if items else None
