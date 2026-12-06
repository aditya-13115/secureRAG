from __future__ import annotations

from pydantic import BaseModel


class ReadableDocument(BaseModel):
    id: int
    title: str
    status: str


class DepartmentShelf(BaseModel):
    code: str
    name: str
    # Only documents the current user may read. Documents they can't read
    # are never counted, so the response reveals nothing about them.
    documents: list[ReadableDocument]


class AccessSummaryResponse(BaseModel):
    email: str
    searchable_count: int
    departments: list[DepartmentShelf]
