from __future__ import annotations

from app.llm.prompts import sanitize_citations
from app.llm.service import get_cited_sources
from app.retrieval.types import SearchResult


def _source(document_id: int) -> SearchResult:
    return SearchResult(
        chunk_id=f"chunk-{document_id}",
        text="...",
        score=1.0,
        metadata={"document_id": document_id, "citation": f"doc {document_id}"},
    )


SOURCE_MAP = {"S1": _source(4), "S2": _source(2)}


def test_fullwidth_citations_from_gpt_oss_are_recognised():
    # Seen in the end-to-end eval: gpt-oss-20b answered with 【S1】【S2】.
    answer = sanitize_citations(
        "Q2 revenue was INR 108.2 million【S1】【S2†L3-L5】.",
        SOURCE_MAP,
    )

    assert answer == "Q2 revenue was INR 108.2 million[S1][S2]."
    assert [source_id for source_id, _ in get_cited_sources(answer, SOURCE_MAP)] == ["S1", "S2"]


def test_grouped_citations_are_split():
    assert sanitize_citations("Done [S1, S2].", SOURCE_MAP) == "Done [S1][S2]."
    assert sanitize_citations("Done [S1; 2].", SOURCE_MAP) == "Done [S1][S2]."


def test_unknown_sources_are_still_dropped():
    assert sanitize_citations("Made up【S9】 and [S7].", SOURCE_MAP) == "Made up and ."


def test_plain_citations_are_unchanged():
    assert sanitize_citations("Fine [S1].", SOURCE_MAP) == "Fine [S1]."
