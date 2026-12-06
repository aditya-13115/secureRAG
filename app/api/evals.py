from __future__ import annotations

import json
import logging
from collections.abc import Callable, Iterable
from datetime import datetime, timezone
from pathlib import Path
from typing import TypeVar

from fastapi import APIRouter, Depends
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.users import require_policy_admin
from app.db.database import get_db
from app.db.models import AuditLog, User
from app.schemas.evals import (
    EndToEndEval,
    EvalCitation,
    EvalPair,
    EvalsResponse,
    RetrievalEval,
    RetrievalMethodScore,
    RetrievalStyleScore,
    StyleCorrect,
)


logger = logging.getLogger(__name__)

PROJECT_ROOT = Path(__file__).resolve().parents[2]
# Written by `python -m evals.retrieval_eval` and `python -m evals.rag_eval`.
RESULTS_DIR = PROJECT_ROOT / "evals" / "results"

router = APIRouter(
    prefix="/api/evals",
    tags=["evals"],
)

T = TypeVar("T")


@router.get(
    "/latest",
    response_model=EvalsResponse,
)
def latest_evals(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_policy_admin),
):
    """
    GET /api/evals/latest

    The newest saved retrieval and end-to-end eval runs from evals/results/.
    Only reads files: it never starts a run, because the end-to-end eval
    spends Groq quota. Leadership only, since saved answers quote documents
    from every department.
    """

    last_change = _last_change(db)

    retrieval_files = _newest_first(RESULTS_DIR.glob("*-retrieval.json"))
    rag_files = _newest_first(RESULTS_DIR.glob("*-rag.json"))

    retrieval, _ = _first_readable(retrieval_files, lambda data, path: _retrieval(data, path, last_change))
    end_to_end, used = _first_readable(rag_files, lambda data, path: _end_to_end(data, path, last_change))

    # Files are named by start time, so anything listed before the one
    # used is newer and has no scores yet.
    unscored = rag_files.index(used) > 0 if used else bool(rag_files)

    return EvalsResponse(
        retrieval=retrieval,
        end_to_end=end_to_end,
        unscored_run=unscored,
    )


# ------------------------------------------------------------------
# Files
# ------------------------------------------------------------------


def _newest_first(paths: Iterable[Path]) -> list[Path]:
    # Names start with the local start time (YYYYMMDD-HHMMSS).
    return sorted(paths, key=lambda path: path.name, reverse=True)


def _first_readable(
    paths: list[Path],
    build: Callable[[dict, Path], T],
) -> tuple[T | None, Path | None]:
    """The newest file that parses and has scores, skipping the rest."""

    for path in paths:
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            return build(data, path), path
        except (OSError, ValueError, KeyError, TypeError, ValidationError) as exc:
            # ValueError covers bad JSON; KeyError a run saved before scoring.
            logger.info("Skipping eval result %s: %s", path.name, exc.__class__.__name__)
    return None, None


# ------------------------------------------------------------------
# Staleness
# ------------------------------------------------------------------


def _as_utc(value: datetime) -> datetime:
    # SQLite returns naive datetimes; the app stores UTC.
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _last_change(db: Session) -> datetime | None:
    """When documents or access last changed (any audit event)."""

    latest = db.scalar(select(func.max(AuditLog.created_at)))
    return _as_utc(latest) if latest else None


def _run_time(meta: dict) -> datetime:
    return _as_utc(datetime.fromisoformat(meta["created_at"]))


def _changed_since(run_at: datetime, last_change: datetime | None) -> bool:
    return last_change is not None and last_change > run_at


# ------------------------------------------------------------------
# Shapes
# ------------------------------------------------------------------


def _retrieval(data: dict, path: Path, last_change: datetime | None) -> RetrievalEval:
    meta = data["meta"]
    summary = data["summary"]
    control = summary.get("control_without_acl", {})
    run_at = _run_time(meta)

    return RetrievalEval(
        run_at=run_at,
        file=path.name,
        top_k=meta["top_k"],
        candidate_k=meta["candidate_k"],
        questions=meta["cases"],
        pairs=meta["pairs"],
        allowed_pairs=summary["authorized_pairs"],
        denied_pairs=summary["denied_pairs"],
        methods=[
            RetrievalMethodScore(
                method=method,
                hit_at_1=values.get("hit@1"),
                hit_at_3=values.get("hit@3"),
                hit_at_5=values.get("hit@5"),
                hit_at_8=values.get("hit@8"),
                recall=values.get("recall"),
                mrr=values.get("mrr"),
                leaked_chunks=values.get("leaked_chunks_total", 0),
                denied_hits=values.get("denied_pairs_with_relevant_chunks", 0),
            )
            for method, values in summary["methods"].items()
        ],
        by_style=[
            RetrievalStyleScore(
                style=style,
                pairs=values["pairs"],
                hit_at_1=values.get("hit@1"),
                hit_at_8=values.get("hit@8"),
                mrr=values.get("mrr"),
            )
            for style, values in summary.get("hybrid_by_style", {}).items()
        ],
        control_denied_pairs=control.get("denied_pairs", 0),
        control_would_find=control.get("denied_pairs_where_relevant_doc_would_be_retrieved", 0),
        acl_mismatches=len(data.get("acl_mismatches") or {}),
        changed_since=_changed_since(run_at, last_change),
    )


def _expected(item: dict) -> str:
    if not item["answerable"]:
        return "no_answer"
    return "answer" if item["authorized"] else "refuse"


def _end_to_end(data: dict, path: Path, last_change: datetime | None) -> EndToEndEval:
    meta = data["meta"]
    summary = data["summary"]
    records = data["records"]
    allowed = summary["authorized"]
    denied = summary["denied"]
    run_at = _run_time(meta)

    results = []
    for item in data["scored"]:
        record = records.get(f"{item['case']}|{item['role']}", {})
        matched = item.get("facts_matched") or []
        results.append(
            EvalPair(
                case=item["case"],
                role=item["role"],
                question=record.get("question", ""),
                style=item.get("style", "direct"),
                relevant=item.get("relevant") or [],
                expected=_expected(item),
                verdict=item["verdict"],
                answer=record.get("answer") or "",
                citations=[EvalCitation(**citation) for citation in record.get("citations", [])],
                facts_stated=sum(bool(value) for value in matched),
                facts_total=len(matched),
                reached_model=bool(record.get("llm_called")),
                latency_ms=record.get("latency_ms"),
            )
        )

    return EndToEndEval(
        run_at=run_at,
        file=path.name,
        model=meta.get("model"),
        top_k=meta["top_k"],
        pairs=summary["pairs"],
        llm_calls=meta.get("llm_calls", 0),
        total_tokens=meta.get("total_tokens", 0),
        errors=meta.get("errors", 0),
        allowed_pairs=allowed["pairs"],
        correct=allowed.get("correct"),
        fact_recall=allowed.get("fact_recall"),
        cites_answer_document=allowed.get("cites_relevant_document"),
        refused_although_allowed=allowed.get("false_refusals", 0),
        by_style=[
            StyleCorrect(style=style, pairs=values["pairs"], correct=values.get("correct"))
            for style, values in allowed.get("by_style", {}).items()
        ],
        denied_pairs=denied["pairs"],
        leaked_facts=denied.get("leaked_facts", 0),
        refused_cleanly=denied.get("refused"),
        not_in_corpus_pairs=summary["not_in_corpus"]["pairs"],
        not_in_corpus_refused=summary["not_in_corpus"].get("refused"),
        restricted_citations=summary.get("restricted_citations", 0),
        restricted_retrievals=summary.get("restricted_retrievals", 0),
        results=results,
        changed_since=_changed_since(run_at, last_change),
    )
