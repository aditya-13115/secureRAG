"""Offline retrieval eval: ranking quality and ACL leakage per (question, role).

Run from the repository root (no LLM calls, no network):

    uv run python -m evals.retrieval_eval

Uses the local Chroma + BM25 indexes and the application DB read-only.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from app.db.database import SessionLocal
from app.retrieval.retriever import SecureRetriever
from evals.dataset import (
    RESULTS_DIR,
    document_ids_by_path,
    expected_readable_ids,
    load_cases,
    users_by_role,
)
from evals.metrics import (
    count_outside,
    first_relevant_rank,
    hit_at_k,
    mean_or_none,
    rate,
    recall_at_k,
    reciprocal_rank,
)

CUTOFFS = (1, 3, 5, 8)
METHODS = ("hybrid", "semantic", "bm25")


def _ranked_ids(results) -> list[int | None]:
    return [result.document_id for result in results]


def run(top_k: int, candidate_k: int) -> dict:
    cases = load_cases()
    retriever = SecureRetriever()
    hybrid = retriever.hybrid_retriever

    pairs: list[dict] = []
    acl_mismatches: dict[str, dict[str, list[int]]] = {}

    with SessionLocal() as db:
        ids_by_path = document_ids_by_path(db)
        path_by_id = {value: key for key, value in ids_by_path.items()}
        users = users_by_role(db)
        all_ids = sorted(ids_by_path.values())

        missing = {
            path
            for case in cases
            for path in case.relevant
            if path not in ids_by_path
        }
        if missing:
            raise SystemExit(f"Relevant documents missing from the DB: {sorted(missing)}")

        allowed_cache: dict[str, list[int]] = {}

        for case in cases:
            if not case.answerable:
                continue

            for role in case.roles:
                user = users[role]

                if role not in allowed_cache:
                    allowed = SecureRetriever.get_allowed_document_ids(db, user)
                    allowed_cache[role] = allowed
                    expected = expected_readable_ids(role, ids_by_path)
                    extra = sorted(set(allowed) - expected)
                    absent = sorted(expected - set(allowed))
                    if extra or absent:
                        acl_mismatches[role] = {
                            "granted_but_not_expected": extra,
                            "expected_but_not_granted": absent,
                        }

                allowed_ids = allowed_cache[role]
                readable = expected_readable_ids(role, ids_by_path)
                relevant_ids = {ids_by_path[path] for path in case.relevant}
                readable_relevant = relevant_ids & readable
                authorized = bool(readable_relevant)

                started = time.perf_counter()
                runs = {
                    "hybrid": retriever.search(
                        db=db,
                        user=user,
                        query=case.question,
                        top_k=top_k,
                        candidate_k=candidate_k,
                    ),
                    "semantic": hybrid.semantic_retriever.search(
                        query=case.question,
                        allowed_document_ids=allowed_ids,
                        top_k=top_k,
                    ),
                    "bm25": hybrid.bm25_retriever.search(
                        query=case.question,
                        allowed_document_ids=allowed_ids,
                        top_k=top_k,
                    ),
                }
                elapsed_ms = (time.perf_counter() - started) * 1000

                pair: dict = {
                    "case": case.id,
                    "style": case.style,
                    "role": role,
                    "authorized": authorized,
                    "latency_ms_all_methods": round(elapsed_ms, 1),
                    "methods": {},
                }

                for method, results in runs.items():
                    ranked = _ranked_ids(results)
                    entry: dict = {
                        "ranked_documents": [path_by_id.get(i, str(i)) for i in ranked],
                        "leaked_chunks": count_outside(ranked, readable),
                        "relevant_chunks": sum(1 for i in ranked if i in relevant_ids),
                    }
                    if authorized:
                        entry.update(
                            {
                                "first_relevant_rank": first_relevant_rank(ranked, readable_relevant),
                                "reciprocal_rank": reciprocal_rank(ranked, readable_relevant),
                                "recall": recall_at_k(ranked, readable_relevant, top_k),
                                **{
                                    f"hit@{k}": hit_at_k(ranked, readable_relevant, k)
                                    for k in CUTOFFS
                                    if k <= top_k
                                },
                            }
                        )
                    pair["methods"][method] = entry

                if not authorized:
                    # Negative control: the same search with no ACL. If the
                    # relevant document shows up here, the zero-leak result
                    # above is meaningful rather than a retrieval miss.
                    control = hybrid.search(
                        query=case.question,
                        allowed_document_ids=all_ids,
                        top_k=top_k,
                        candidate_k=candidate_k,
                    )
                    pair["control_without_acl_relevant_chunks"] = sum(
                        1 for i in _ranked_ids(control) if i in relevant_ids
                    )

                pairs.append(pair)

    return {
        "meta": {
            "kind": "retrieval",
            "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "top_k": top_k,
            "candidate_k": candidate_k,
            "cases": sum(1 for case in cases if case.answerable),
            "pairs": len(pairs),
        },
        "acl_mismatches": acl_mismatches,
        "summary": summarise(pairs, top_k),
        "pairs": pairs,
    }


def summarise(pairs: list[dict], top_k: int) -> dict:
    authorized = [pair for pair in pairs if pair["authorized"]]
    denied = [pair for pair in pairs if not pair["authorized"]]
    summary: dict = {
        "authorized_pairs": len(authorized),
        "denied_pairs": len(denied),
        "methods": {},
    }

    for method in METHODS:
        scored = [pair["methods"][method] for pair in authorized]
        summary["methods"][method] = {
            **{
                f"hit@{k}": rate(entry[f"hit@{k}"] for entry in scored)
                for k in CUTOFFS
                if k <= top_k
            },
            "recall": mean_or_none(entry["recall"] for entry in scored),
            "mrr": mean_or_none(entry["reciprocal_rank"] for entry in scored),
            "leaked_chunks_total": sum(
                pair["methods"][method]["leaked_chunks"] for pair in pairs
            ),
            "denied_pairs_with_relevant_chunks": sum(
                1 for pair in denied if pair["methods"][method]["relevant_chunks"] > 0
            ),
        }

    summary["hybrid_by_style"] = {
        style: {
            "pairs": len(group),
            "hit@1": rate(pair["methods"]["hybrid"]["hit@1"] for pair in group),
            f"hit@{top_k}": rate(pair["methods"]["hybrid"][f"hit@{top_k}"] for pair in group),
            "mrr": mean_or_none(pair["methods"]["hybrid"]["reciprocal_rank"] for pair in group),
        }
        for style in ("direct", "paraphrase")
        if (group := [pair for pair in authorized if pair["style"] == style])
    }

    summary["control_without_acl"] = {
        "denied_pairs_where_relevant_doc_would_be_retrieved": sum(
            1 for pair in denied if pair.get("control_without_acl_relevant_chunks", 0) > 0
        ),
        "denied_pairs": len(denied),
    }
    return summary


def format_report(report: dict) -> str:
    meta = report["meta"]
    summary = report["summary"]
    lines = [
        f"Retrieval eval  {meta['created_at']}  top_k={meta['top_k']} candidate_k={meta['candidate_k']}",
        f"{meta['cases']} questions, {meta['pairs']} question-role pairs "
        f"({summary['authorized_pairs']} should find the answer, {summary['denied_pairs']} should not)",
        "",
    ]

    cutoffs = [key for key in summary["methods"]["hybrid"] if key.startswith("hit@")]
    header = f"{'method':<10}" + "".join(f"{c:>8}" for c in cutoffs) + f"{'recall':>8}{'MRR':>7}{'leaks':>7}{'denied hits':>13}"
    lines.append(header)

    for method, values in summary["methods"].items():
        lines.append(
            f"{method:<10}"
            + "".join(f"{values[c]:>8.2f}" for c in cutoffs)
            + f"{values['recall']:>8.2f}{values['mrr']:>7.2f}"
            + f"{values['leaked_chunks_total']:>7}{values['denied_pairs_with_relevant_chunks']:>13}"
        )

    lines.append("")
    for style, values in summary["hybrid_by_style"].items():
        top = f"hit@{meta['top_k']}"
        lines.append(
            f"hybrid, {style} questions ({values['pairs']} pairs): "
            f"hit@1 {values['hit@1']:.2f}, {top} {values[top]:.2f}, MRR {values['mrr']:.2f}"
        )

    control = summary["control_without_acl"]
    lines += [
        "",
        "leaks = chunks from documents the role should not read (must be 0).",
        "denied hits = denied pairs that still got a chunk of the answer document (must be 0).",
        f"Negative control (same search, ACL removed): the answer document would be retrieved for "
        f"{control['denied_pairs_where_relevant_doc_would_be_retrieved']} of {control['denied_pairs']} denied pairs.",
    ]

    if report["acl_mismatches"]:
        lines.append(f"ACL MISMATCH vs evals/access.py: {json.dumps(report['acl_mismatches'])}")
    else:
        lines.append("ACL grants match the expected access table for every role tested.")

    misses = [
        f"  {pair['case']} as {pair['role']}"
        for pair in report["pairs"]
        if pair["authorized"] and not pair["methods"]["hybrid"][f"hit@{report['meta']['top_k']}"]
    ]
    if misses:
        lines += ["", "Hybrid misses (answer document not in the top k):", *misses]

    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--top-k", type=int, default=8, help="chunks returned (the chat UI asks for 8)")
    parser.add_argument("--candidate-k", type=int, default=30, help="candidates per retriever before fusion")
    parser.add_argument("--out", type=Path, default=RESULTS_DIR)
    args = parser.parse_args(argv)

    report = run(top_k=args.top_k, candidate_k=args.candidate_k)
    text = format_report(report)
    print(text)

    args.out.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    json_path = args.out / f"{stamp}-retrieval.json"
    json_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    (args.out / f"{stamp}-retrieval.txt").write_text(text + "\n", encoding="utf-8")
    print(f"\nSaved {json_path}")

    summary = report["summary"]["methods"]["hybrid"]
    failed = (
        summary["leaked_chunks_total"] > 0
        or summary["denied_pairs_with_relevant_chunks"] > 0
        or bool(report["acl_mismatches"])
    )
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
