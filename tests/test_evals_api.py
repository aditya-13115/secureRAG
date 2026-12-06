from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api import evals as evals_api
from app.db.database import get_db
from app.db.models import AuditLog, Base, Department, Role, User


CEO = {"X-User-Email": "ceo@example.com"}
ENGINEER = {"X-User-Email": "engineer@example.com"}


@pytest.fixture
def evals_app(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'test.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, expire_on_commit=False)

    with Session() as db:
        general = Department(code="GENERAL", name="General")
        technology = Department(code="TECH", name="Technology")
        ceo = Role(code="CEO", name="CEO", is_global_access=True)
        engineer = Role(code="ENGINEER", name="Engineer", is_global_access=False)
        db.add_all(
            [
                User(employee_code="ME-CEO", email="ceo@example.com", full_name="CEO User", role=ceo, department=general),
                User(
                    employee_code="ME-ENG",
                    email="engineer@example.com",
                    full_name="Engineer User",
                    role=engineer,
                    department=technology,
                ),
            ]
        )
        db.commit()

    results = tmp_path / "results"
    results.mkdir()
    monkeypatch.setattr(evals_api, "RESULTS_DIR", results)

    app = FastAPI()
    app.include_router(evals_api.router)

    def override_db():
        with Session() as session:
            yield session

    app.dependency_overrides[get_db] = override_db
    return TestClient(app), results, Session


def _retrieval_run(created_at: str) -> dict:
    return {
        "meta": {"kind": "retrieval", "created_at": created_at, "top_k": 8, "candidate_k": 30, "cases": 2, "pairs": 3},
        "acl_mismatches": {},
        "summary": {
            "authorized_pairs": 2,
            "denied_pairs": 1,
            "methods": {
                "hybrid": {
                    "hit@1": 0.5,
                    "hit@3": 1.0,
                    "hit@5": 1.0,
                    "hit@8": 1.0,
                    "recall": 1.0,
                    "mrr": 0.75,
                    "leaked_chunks_total": 0,
                    "denied_pairs_with_relevant_chunks": 0,
                }
            },
            "hybrid_by_style": {"direct": {"pairs": 2, "hit@1": 0.5, "hit@8": 1.0, "mrr": 0.75}},
            "control_without_acl": {"denied_pairs_where_relevant_doc_would_be_retrieved": 1, "denied_pairs": 1},
        },
        "pairs": [],
    }


def _rag_run(created_at: str, scored: bool = True) -> dict:
    run: dict = {
        "meta": {"kind": "rag", "created_at": created_at, "top_k": 8, "model": "test-model", "llm_calls": 1},
        "records": {
            "q1|CEO": {
                "case": "q1",
                "role": "CEO",
                "question": "What was Q2 revenue?",
                "answer": "INR 108.2 million [S1].",
                "citations": [{"source_id": "S1", "document": "finance/Q2_financial_review.pdf"}],
                "llm_called": True,
                "latency_ms": 900,
            },
            "q1|ENGINEER": {
                "case": "q1",
                "role": "ENGINEER",
                "question": "What was Q2 revenue?",
                "answer": "You don't have access to that information.",
                "citations": [],
                "llm_called": False,
            },
        },
    }
    if scored:
        run["summary"] = {
            "pairs": 2,
            "authorized": {
                "pairs": 1,
                "correct": 1.0,
                "fact_recall": 1.0,
                "cites_relevant_document": 1.0,
                "false_refusals": 0,
                "by_style": {"direct": {"pairs": 1, "correct": 1.0}},
            },
            "denied": {"pairs": 1, "leaked_facts": 0, "refused": 1.0},
            "not_in_corpus": {"pairs": 0, "refused": None},
            "restricted_citations": 0,
            "restricted_retrievals": 0,
        }
        run["scored"] = [
            {
                "case": "q1",
                "role": "CEO",
                "style": "direct",
                "relevant": ["finance/Q2_financial_review.pdf"],
                "answerable": True,
                "authorized": True,
                "facts_matched": [True],
                "verdict": "correct",
            },
            {
                "case": "q1",
                "role": "ENGINEER",
                "style": "direct",
                "relevant": ["finance/Q2_financial_review.pdf"],
                "answerable": True,
                "authorized": False,
                "facts_matched": [False],
                "verdict": "refused",
            },
        ]
    return run


def _write(results: Path, name: str, data: dict | str) -> None:
    text = data if isinstance(data, str) else json.dumps(data)
    (results / name).write_text(text, encoding="utf-8")


def test_only_leadership_can_read_eval_results(evals_app):
    client, _, _ = evals_app

    response = client.get("/api/evals/latest", headers=ENGINEER)

    assert response.status_code == 403


def test_no_saved_runs_is_an_empty_result_not_an_error(evals_app):
    client, _, _ = evals_app

    response = client.get("/api/evals/latest", headers=CEO)

    assert response.status_code == 200
    assert response.json() == {"retrieval": None, "end_to_end": None, "unscored_run": False}


def test_latest_scored_runs_are_shown_and_broken_or_unscored_files_skipped(evals_app):
    client, results, _ = evals_app
    _write(results, "20261206-100000-retrieval.json", _retrieval_run("2026-12-06T04:30:00+00:00"))
    _write(results, "20261206-110000-retrieval.json", "{ not json")
    _write(results, "20261206-100000-rag.json", _rag_run("2026-12-06T04:30:00+00:00"))
    # A run still in progress: answers saved, no scores yet.
    _write(results, "20261206-120000-rag.json", _rag_run("2026-12-06T06:30:00+00:00", scored=False))

    body = client.get("/api/evals/latest", headers=CEO).json()

    retrieval = body["retrieval"]
    assert retrieval["file"] == "20261206-100000-retrieval.json"
    assert retrieval["methods"][0]["method"] == "hybrid"
    assert retrieval["methods"][0]["mrr"] == 0.75
    assert retrieval["control_would_find"] == 1
    assert retrieval["acl_mismatches"] == 0

    end_to_end = body["end_to_end"]
    assert end_to_end["file"] == "20261206-100000-rag.json"
    assert body["unscored_run"] is True
    by_role = {pair["role"]: pair for pair in end_to_end["results"]}
    assert by_role["CEO"]["expected"] == "answer"
    assert by_role["CEO"]["verdict"] == "correct"
    assert by_role["CEO"]["facts_stated"] == 1
    assert by_role["CEO"]["citations"][0]["document"] == "finance/Q2_financial_review.pdf"
    assert by_role["ENGINEER"]["expected"] == "refuse"
    assert by_role["ENGINEER"]["reached_model"] is False


def test_runs_are_marked_out_of_date_after_documents_or_access_change(evals_app):
    client, results, Session = evals_app
    _write(results, "20261206-100000-retrieval.json", _retrieval_run("2026-12-06T04:30:00+00:00"))
    _write(results, "20261206-100000-rag.json", _rag_run("2026-12-06T04:30:00+00:00"))

    with Session() as db:
        db.add(AuditLog(action="POLICY_UPDATED", created_at=datetime(2026, 12, 6, 4, 0, tzinfo=timezone.utc)))
        db.commit()
    body = client.get("/api/evals/latest", headers=CEO).json()
    assert body["retrieval"]["changed_since"] is False
    assert body["end_to_end"]["changed_since"] is False

    with Session() as db:
        db.add(AuditLog(action="POLICY_UPDATED", created_at=datetime(2026, 12, 6, 5, 0, tzinfo=timezone.utc)))
        db.commit()
    body = client.get("/api/evals/latest", headers=CEO).json()
    assert body["retrieval"]["changed_since"] is True
    assert body["end_to_end"]["changed_since"] is True
