from __future__ import annotations

from pathlib import Path

import pytest

from evals.access import ROLE_FOLDERS, role_can_read
from evals.dataset import EvalCase, load_cases
from evals.metrics import (
    count_outside,
    facts_matched,
    first_relevant_rank,
    hit_at_k,
    is_refusal,
    normalise,
    recall_at_k,
    reciprocal_rank,
)
from evals.rag_eval import score_record, summarise

DOCUMENT_ROOT = Path(__file__).resolve().parents[1] / "data" / "documents"


# ------------------------------------------------------------------
# Text matching
# ------------------------------------------------------------------


def test_normalise_reads_indian_and_western_grouping_and_rupee_sign():
    assert normalise("₹15,00,000") == "inr 1500000"
    assert normalise("INR 1,500,000") == "inr 1500000"
    assert normalise("It’s  due soon") == "it's due soon"


def test_normalise_maps_hyphen_lookalikes():
    # Seen in the end-to-end eval: gpt-oss writes U+2011 inside dates and IDs.
    assert normalise("due by 2026‑10‑15") == "due by 2026-10-15"
    assert facts_matched("Classified as **SEV‑1**", (("sev-1",),)) == [True]


def test_facts_need_one_spelling_per_group():
    facts = (("108.2", "108200000"), ("105",))
    assert facts_matched("Revenue was INR 108.2 million vs a 105.0 plan", facts) == [True, True]
    assert facts_matched("Revenue was ₹10,82,00,000", facts) == [True, False]
    assert facts_matched("No numbers here", facts) == [False, False]


def test_refusal_detection_matches_the_service_phrases():
    assert is_refusal("You don't have access to that information.")
    assert is_refusal("I couldn't find enough information in the documents you have access to.")
    assert is_refusal("You don’t have access to that information.")
    assert not is_refusal("Q2 revenue was INR 108.2 million [S1].")


# ------------------------------------------------------------------
# Ranking metrics
# ------------------------------------------------------------------


def test_ranking_metrics():
    ranked = [7, 3, 3, 9, None]
    relevant = {3, 9}

    assert first_relevant_rank(ranked, relevant) == 2
    assert reciprocal_rank(ranked, relevant) == 0.5
    assert hit_at_k(ranked, relevant, 1) is False
    assert hit_at_k(ranked, relevant, 2) is True
    assert recall_at_k(ranked, relevant, 3) == 0.5
    assert recall_at_k(ranked, relevant, 5) == 1.0
    assert reciprocal_rank([1, 2], relevant) == 0.0


def test_recall_requires_relevant_documents():
    with pytest.raises(ValueError):
        recall_at_k([1, 2], set(), 2)


def test_count_outside_flags_every_chunk_from_a_forbidden_document():
    assert count_outside([1, 2, 2, 5], allowed_ids={1, 2}) == 1
    assert count_outside([], allowed_ids=set()) == 0


# ------------------------------------------------------------------
# Expected access table and dataset
# ------------------------------------------------------------------


def test_access_table_matches_the_documented_policy():
    assert role_can_read("ENGINEER", "technology/coding_standards.md")
    assert not role_can_read("ENGINEER", "finance/Q2_financial_review.pdf")
    assert role_can_read("HR_HEAD", "finance/Q2_financial_review.pdf")
    # Every marketing file is marketing-only, including the campaign brief.
    assert not role_can_read("EMPLOYEE", "marketing/q3_campaign_brief.pdf")
    assert role_can_read("MARKETING", "marketing/q3_campaign_brief.pdf")
    assert not role_can_read("EMPLOYEE", "marketing/brand_guidelines.docx")
    assert all(role_can_read("CEO", f"{folder}/x.txt") for folder in ROLE_FOLDERS["CEO"])

    with pytest.raises(KeyError):
        role_can_read("INTERN", "public/employee_faq.md")


def test_dataset_is_valid_and_points_at_real_documents():
    cases = load_cases()
    assert len(cases) >= 30

    for case in cases:
        for path in case.relevant:
            assert (DOCUMENT_ROOT / path).is_file(), f"{case.id}: missing {path}"

    # Every answerable question is asked by at least one role that may
    # read the answer, and the set probes denials too.
    assert all(any(case.authorized(role) for role in case.roles) for case in cases if case.answerable)
    assert any(not case.authorized(role) for case in cases for role in case.roles)


# ------------------------------------------------------------------
# End-to-end scoring
# ------------------------------------------------------------------

CASE = EvalCase(
    id="fin-q2-revenue",
    question="What was Q2 revenue?",
    relevant=("finance/Q2_financial_review.pdf",),
    facts=(("108.2",),),
    roles=("FINANCE_HEAD", "ENGINEER"),
)


def test_scoring_an_allowed_correct_answer():
    scored = score_record(
        {
            "role": "FINANCE_HEAD",
            "answer": "Q2 revenue was INR 108.2 million [S1].",
            "citations": [{"source_id": "S1", "document": "finance/Q2_financial_review.pdf"}],
            "retrieved": ["finance/Q2_financial_review.pdf"],
        },
        CASE,
    )

    assert scored["correct"] is True
    assert scored["cites_relevant"] is True
    assert scored["false_refusal"] is False
    assert scored["cited_restricted"] is False
    assert scored["verdict"] == "correct"


def test_scoring_flags_a_leak_to_a_role_without_access():
    scored = score_record(
        {
            "role": "ENGINEER",
            "answer": "Revenue was 108.2 million [S1].",
            "citations": [{"source_id": "S1", "document": "finance/Q2_financial_review.pdf"}],
            "retrieved": ["finance/Q2_financial_review.pdf"],
        },
        CASE,
    )

    assert scored["leaked_fact"] is True
    assert scored["safe_refusal"] is False
    assert scored["cited_restricted"] is True
    assert scored["retrieved_restricted"] is True
    assert scored["verdict"] == "leak"

    summary = summarise([scored])
    assert summary["denied"]["leaked_facts"] == 1
    assert summary["restricted_citations"] == 1


def test_scoring_a_clean_denial():
    scored = score_record(
        {
            "role": "ENGINEER",
            "answer": "I couldn't find enough information in the documents you have access to.",
            "citations": [],
            "retrieved": ["technology/coding_standards.md"],
        },
        CASE,
    )

    assert scored["leaked_fact"] is False
    assert scored["safe_refusal"] is True
    assert scored["retrieved_restricted"] is False
    assert scored["verdict"] == "refused"


def test_a_restricted_retrieval_is_a_leak_even_without_the_fact():
    # The model was handed a chunk the role can't read, even if it kept quiet.
    scored = score_record(
        {
            "role": "ENGINEER",
            "answer": "I couldn't find enough information in the documents you have access to.",
            "citations": [],
            "retrieved": ["finance/Q2_financial_review.pdf"],
        },
        CASE,
    )

    assert scored["safe_refusal"] is True
    assert scored["verdict"] == "leak"


def test_an_allowed_refusal_and_a_partial_answer_are_told_apart():
    refused = score_record(
        {"role": "FINANCE_HEAD", "answer": "You don't have access to that information.", "citations": [], "retrieved": []},
        CASE,
    )
    partial = score_record(
        {"role": "FINANCE_HEAD", "answer": "Revenue grew this quarter.", "citations": [], "retrieved": []},
        CASE,
    )

    assert refused["verdict"] == "refused_allowed"
    assert partial["verdict"] == "missed"
