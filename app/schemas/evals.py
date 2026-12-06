from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class RetrievalMethodScore(BaseModel):
    """Ranking quality of one retriever. Rates are 0-1, None when unmeasured."""

    method: str
    hit_at_1: float | None = None
    hit_at_3: float | None = None
    hit_at_5: float | None = None
    hit_at_8: float | None = None
    recall: float | None = None
    mrr: float | None = None
    leaked_chunks: int = 0
    denied_hits: int = 0


class RetrievalStyleScore(BaseModel):
    style: str
    pairs: int
    hit_at_1: float | None = None
    hit_at_8: float | None = None
    mrr: float | None = None


class RetrievalEval(BaseModel):
    run_at: datetime
    file: str
    top_k: int
    candidate_k: int
    questions: int
    pairs: int
    allowed_pairs: int
    denied_pairs: int
    methods: list[RetrievalMethodScore]
    by_style: list[RetrievalStyleScore]
    # The same searches with the access check removed: how many denied
    # pairs would have found the answer. Shows the leak check can fail.
    control_denied_pairs: int
    control_would_find: int
    acl_mismatches: int
    changed_since: bool


class EvalCitation(BaseModel):
    source_id: str
    document: str


class EvalPair(BaseModel):
    """One question asked as one role, with the saved answer and its verdict."""

    case: str
    role: str
    question: str
    style: str
    relevant: list[str] = Field(default_factory=list)
    # answer: the role may read the answer; refuse: it may not;
    # no_answer: nothing in the corpus answers it.
    expected: str
    # correct, missed, refused_allowed, refused, not_refused or leak.
    verdict: str
    answer: str
    citations: list[EvalCitation] = Field(default_factory=list)
    facts_stated: int
    facts_total: int
    reached_model: bool
    latency_ms: int | None = None


class StyleCorrect(BaseModel):
    style: str
    pairs: int
    correct: float | None = None


class EndToEndEval(BaseModel):
    run_at: datetime
    file: str
    model: str | None = None
    top_k: int
    pairs: int
    llm_calls: int
    total_tokens: int
    errors: int
    allowed_pairs: int
    correct: float | None = None
    fact_recall: float | None = None
    cites_answer_document: float | None = None
    refused_although_allowed: int
    by_style: list[StyleCorrect]
    denied_pairs: int
    leaked_facts: int
    refused_cleanly: float | None = None
    not_in_corpus_pairs: int
    not_in_corpus_refused: float | None = None
    restricted_citations: int
    restricted_retrievals: int
    results: list[EvalPair]
    changed_since: bool


class EvalsResponse(BaseModel):
    retrieval: RetrievalEval | None = None
    end_to_end: EndToEndEval | None = None
    # A newer end-to-end run has no scores yet: still running, or it
    # stopped before scoring. The newest scored run is shown instead.
    unscored_run: bool = False
