"""Load the labelled eval cases and resolve them against the application DB."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import Document, Role, User
from evals.access import ROLE_FOLDERS, role_can_read

EVALS_DIR = Path(__file__).resolve().parent
DATASET_PATH = EVALS_DIR / "dataset.json"
RESULTS_DIR = EVALS_DIR / "results"


@dataclass(frozen=True, slots=True)
class EvalCase:
    id: str
    question: str
    relevant: tuple[str, ...]
    facts: tuple[tuple[str, ...], ...]
    roles: tuple[str, ...]
    # "direct" reuses the document's wording; "paraphrase" avoids it.
    style: str = "direct"

    @property
    def answerable(self) -> bool:
        return bool(self.relevant)

    def readable_relevant(self, role: str) -> tuple[str, ...]:
        """Relevant documents this role is meant to read."""

        return tuple(
            path for path in self.relevant if role_can_read(role, path)
        )

    def authorized(self, role: str) -> bool:
        """Whether this role is meant to get the answer."""

        return bool(self.readable_relevant(role))


def load_cases(path: Path = DATASET_PATH) -> list[EvalCase]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    cases: list[EvalCase] = []
    seen: set[str] = set()

    for item in raw["cases"]:
        case = EvalCase(
            id=item["id"],
            question=item["question"].strip(),
            relevant=tuple(item["relevant"]),
            facts=tuple(tuple(group) for group in item["facts"]),
            roles=tuple(item["roles"]),
            style=item.get("style", "direct"),
        )

        if case.id in seen:
            raise ValueError(f"Duplicate case id: {case.id}")
        seen.add(case.id)

        if case.style not in {"direct", "paraphrase"}:
            raise ValueError(f"{case.id}: unknown style {case.style!r}")

        if not case.question:
            raise ValueError(f"{case.id}: empty question")

        if case.answerable and not case.facts:
            raise ValueError(f"{case.id}: answerable cases need facts")

        if any(not group for group in case.facts):
            raise ValueError(f"{case.id}: empty fact group")

        unknown_roles = set(case.roles) - set(ROLE_FOLDERS)
        if unknown_roles:
            raise ValueError(f"{case.id}: unknown roles {sorted(unknown_roles)}")

        cases.append(case)

    return cases


def document_ids_by_path(db: Session) -> dict[str, int]:
    rows = db.execute(
        select(Document.relative_path, Document.id)
    ).all()

    return {
        relative_path.replace("\\", "/"): document_id
        for relative_path, document_id in rows
    }


def users_by_role(db: Session) -> dict[str, User]:
    users = db.execute(
        select(User)
        .join(Role, User.role_id == Role.id)
        .where(User.is_active.is_(True))
        .order_by(User.id)
    ).scalars().all()

    by_role: dict[str, User] = {}
    for user in users:
        by_role.setdefault(user.role.code, user)

    return by_role


def expected_readable_ids(
    role: str,
    ids_by_path: dict[str, int],
) -> set[int]:
    return {
        document_id
        for path, document_id in ids_by_path.items()
        if role_can_read(role, path)
    }
