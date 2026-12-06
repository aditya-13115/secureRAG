from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.auth.acl import can_access
from app.auth.users import get_current_user
from app.db.database import get_db
from app.db.models import Department, Document, User
from app.schemas.access import (
    AccessSummaryResponse,
    DepartmentShelf,
    ReadableDocument,
)


router = APIRouter(
    prefix="/api/access",
    tags=["access"],
)

HIDDEN_STATUSES = ("DELETED", "PENDING_POLICY")


@router.get(
    "/summary",
    response_model=AccessSummaryResponse,
)
def access_summary(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """
    GET /api/access/summary

    What the current identity can search, per owning department, decided
    by the same can_access() check that guards retrieval. Departments that
    own approved documents are listed even when the user can read none of
    them, so the UI can show "No access" without counting what is hidden.
    """

    documents = db.execute(
        select(Document)
        .options(
            selectinload(Document.allowed_roles),
            selectinload(Document.allowed_departments),
            selectinload(Document.allowed_users),
        )
        .where(Document.status.not_in(HIDDEN_STATUSES))
        .order_by(Document.title)
    ).scalars().all()

    readable: dict[int, list[ReadableDocument]] = {}
    owning_department_ids: set[int] = set()

    for document in documents:
        owning_department_ids.add(document.owner_department_id)

        if can_access(user, document):
            readable.setdefault(document.owner_department_id, []).append(
                ReadableDocument(
                    id=document.id,
                    title=document.title,
                    status=document.status,
                )
            )

    departments = db.execute(
        select(Department)
        .where(Department.id.in_(owning_department_ids))
        .order_by(Department.name)
    ).scalars().all()

    return AccessSummaryResponse(
        email=user.email,
        searchable_count=sum(
            1
            for items in readable.values()
            for item in items
            if item.status == "INDEXED"
        ),
        departments=[
            DepartmentShelf(
                code=department.code,
                name=department.name,
                documents=readable.get(department.id, []),
            )
            for department in departments
        ],
    )
