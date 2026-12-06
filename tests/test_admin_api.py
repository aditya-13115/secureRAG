from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api import documents as documents_api
from app.db.database import get_db
from app.db.models import Base, Department, Role, User
from app.ingestion import file_registry


class DummyIngestionManager:
    def __init__(self) -> None:
        self.jobs: list[tuple[str, int]] = []

    def enqueue_index(self, document_id: int) -> bool:
        self.jobs.append(("INDEX", document_id))
        return True

    def enqueue_delete(self, document_id: int) -> bool:
        self.jobs.append(("DELETE", document_id))
        return True

    def snapshot(self) -> dict[str, object]:
        return {
            "running": True,
            "queue_depth": len(self.jobs),
            "active_job": None,
            "last_error": None,
            "last_finished_at": None,
        }


@pytest.fixture
def admin_app(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    database_path = tmp_path / "test.db"
    engine = create_engine(
        f"sqlite:///{database_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    Session = sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )

    db = Session()

    general = Department(
        code="GENERAL",
        name="General",
    )
    hr = Department(
        code="HR",
        name="Human Resources",
    )
    technology = Department(
        code="TECH",
        name="Technology",
    )

    ceo_role = Role(
        code="CEO",
        name="CEO",
        is_global_access=True,
    )
    engineer_role = Role(
        code="ENGINEER",
        name="Engineer",
        is_global_access=False,
    )

    db.add_all(
        [
            general,
            hr,
            technology,
            ceo_role,
            engineer_role,
        ]
    )
    db.flush()

    admin = User(
        employee_code="ME-CEO",
        email="ceo@example.com",
        full_name="CEO User",
        role=ceo_role,
        department=general,
        is_active=True,
    )
    engineer = User(
        employee_code="ME-ENG",
        email="engineer@example.com",
        full_name="Engineer User",
        role=engineer_role,
        department=technology,
        is_active=True,
    )

    db.add_all([admin, engineer])
    db.flush()
    admin_role_id = ceo_role.id
    db.commit()
    db.close()

    document_root = tmp_path / "documents"
    document_root.mkdir(parents=True)

    monkeypatch.setattr(
        documents_api,
        "DOCUMENT_ROOT",
        document_root.resolve(),
    )
    monkeypatch.setattr(
        file_registry,
        "DOCUMENT_ROOT",
        document_root.resolve(),
    )

    manager = DummyIngestionManager()
    monkeypatch.setattr(
        documents_api,
        "get_ingestion_manager",
        lambda: manager,
    )

    app = FastAPI()
    app.include_router(documents_api.router)

    def override_db():
        session = Session()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_db

    return app, manager, admin_role_id


def test_admin_upload_policy_audit_and_delete(admin_app):
    app, manager, admin_role_id = admin_app
    client = TestClient(app)

    non_admin = {
        "X-User-Email": "engineer@example.com",
    }
    admin = {
        "X-User-Email": "ceo@example.com",
    }

    assert client.get(
        "/api/documents",
        headers=non_admin,
    ).status_code == 403

    upload = client.post(
        "/api/documents/upload",
        headers=admin,
        data={"category": "hr"},
        files={
            "file": (
                "compensation_test.txt",
                b"Synthetic compensation test document",
                "text/plain",
            )
        },
    )

    assert upload.status_code == 201, upload.text

    detail = upload.json()["document"]
    document_id = detail["id"]

    assert detail["status"] == "PENDING_POLICY"
    assert detail["created_by"]["email"] == "ceo@example.com"
    assert any(
        log["action"] == "REGISTERED"
        for log in detail["audit_logs"]
    )

    policy = {
        "classification": "CONFIDENTIAL",
        "access_scope": "ROLE",
        "department_ids": [],
        "role_ids": [admin_role_id],
        "user_ids": [],
    }

    denied_policy = client.patch(
        f"/api/documents/{document_id}/policy",
        headers=non_admin,
        json=policy,
    )
    assert denied_policy.status_code == 403

    approved = client.patch(
        f"/api/documents/{document_id}/policy",
        headers=admin,
        json=policy,
    )
    assert approved.status_code == 200, approved.text

    detail = approved.json()
    assert detail["status"] == "READY_FOR_INGESTION"
    assert detail["policy_updated_by"]["email"] == "ceo@example.com"
    assert any(
        log["action"] == "POLICY_UPDATED"
        for log in detail["audit_logs"]
    )
    assert ("INDEX", document_id) in manager.jobs

    deleted = client.delete(
        f"/api/documents/{document_id}",
        headers=admin,
    )
    assert deleted.status_code == 200, deleted.text
    assert deleted.json()["status"] == "DELETED"
    assert deleted.json()["file_removed"] is True
    assert ("DELETE", document_id) in manager.jobs

    final_detail = client.get(
        f"/api/documents/{document_id}",
        headers=admin,
    )
    assert final_detail.status_code == 200
    final_data = final_detail.json()
    assert final_data["status"] == "DELETED"
    assert final_data["filesystem"]["exists"] is False
    assert any(
        log["action"] == "DELETE_REQUESTED"
        for log in final_data["audit_logs"]
    )

    # The SQL document remains for audit/history, but it is logically revoked.


# ------------------------------------------------------------------
# Readers, access preview and the per-identity access summary
# ------------------------------------------------------------------

ADMIN = {"X-User-Email": "ceo@example.com"}
ENGINEER = {"X-User-Email": "engineer@example.com"}


def _upload(client: TestClient, category: str, filename: str) -> int:
    response = client.post(
        "/api/documents/upload",
        headers=ADMIN,
        data={"category": category},
        files={"file": (filename, b"Synthetic test document", "text/plain")},
    )
    assert response.status_code == 201, response.text
    return response.json()["document"]["id"]


def _ids(client: TestClient) -> dict[str, int]:
    options = client.get("/api/documents/policy-options", headers=ADMIN).json()
    ids = {department["code"]: department["id"] for department in options["departments"]}
    ids.update({role["code"]: role["id"] for role in options["roles"]})
    ids.update({user["email"]: user["id"] for user in options["users"]})
    return ids


def _policy(scope: str, **acl: list[int]) -> dict:
    return {
        "classification": "INTERNAL",
        "access_scope": scope,
        "department_ids": acl.get("departments", []),
        "role_ids": acl.get("roles", []),
        "user_ids": acl.get("users", []),
    }


def _readers(payload: dict) -> dict[str, str]:
    return {reader["email"]: reader["via"] for reader in payload["readers"]}


def test_access_preview_uses_the_real_access_check(admin_app):
    app, _, _ = admin_app
    client = TestClient(app)
    ids = _ids(client)

    def preview(policy: dict, headers: dict = ADMIN):
        return client.post("/api/documents/access-preview", headers=headers, json=policy)

    technology = preview(_policy("DEPARTMENT", departments=[ids["TECH"]]))
    assert technology.status_code == 200, technology.text
    assert _readers(technology.json()) == {
        "ceo@example.com": "GLOBAL",
        "engineer@example.com": "DEPARTMENT",
    }
    assert technology.json()["total_users"] == 2

    # Leadership always reads; a department the engineer isn't in doesn't.
    assert _readers(preview(_policy("DEPARTMENT", departments=[ids["HR"]])).json()) == {
        "ceo@example.com": "GLOBAL",
    }
    assert _readers(preview(_policy("USER", users=[ids["engineer@example.com"]])).json()) == {
        "ceo@example.com": "GLOBAL",
        "engineer@example.com": "USER",
    }
    assert _readers(preview(_policy("PUBLIC")).json())["engineer@example.com"] == "PUBLIC"

    assert preview(_policy("DEPARTMENT", departments=[999])).status_code == 400
    assert preview(_policy("DEPARTMENT")).status_code == 422
    assert preview(_policy("PUBLIC"), headers=ENGINEER).status_code == 403


def test_detail_and_list_report_who_can_read(admin_app):
    app, _, _ = admin_app
    client = TestClient(app)
    ids = _ids(client)
    document_id = _upload(client, "hr", "readers_test.txt")

    # Waiting for a policy: nobody can read it, not even leadership.
    pending = client.get(f"/api/documents/{document_id}", headers=ADMIN).json()
    assert pending["readers"] == []
    assert pending["reader_count"] == 0

    approved = client.patch(
        f"/api/documents/{document_id}/policy",
        headers=ADMIN,
        json=_policy("ROLE", roles=[ids["ENGINEER"]]),
    ).json()
    assert _readers(approved) == {
        "ceo@example.com": "GLOBAL",
        "engineer@example.com": "ROLE",
    }
    assert approved["reader_count"] == 2

    assert approved["audience"] == [{"kind": "role", "code": "ENGINEER", "name": approved["audience"][0]["name"]}]

    listed = client.get("/api/documents", headers=ADMIN).json()
    row = next(item for item in listed if item["id"] == document_id)
    assert row["reader_count"] == 2
    assert [entry["code"] for entry in row["audience"]] == ["ENGINEER"]

    client.delete(f"/api/documents/{document_id}", headers=ADMIN)
    deleted = client.get(f"/api/documents/{document_id}", headers=ADMIN).json()
    assert deleted["readers"] == []


def test_access_summary_lists_only_what_the_identity_can_read(admin_app):
    from app.api import access as access_api

    app, _, _ = admin_app
    app.include_router(access_api.router)
    client = TestClient(app)
    ids = _ids(client)

    runbook = _upload(client, "technology", "runbook_test.txt")
    client.patch(
        f"/api/documents/{runbook}/policy",
        headers=ADMIN,
        json=_policy("DEPARTMENT", departments=[ids["TECH"]]),
    )
    salaries = _upload(client, "hr", "salaries_test.txt")
    client.patch(
        f"/api/documents/{salaries}/policy",
        headers=ADMIN,
        json=_policy("ROLE", roles=[ids["CEO"]]),
    )
    _upload(client, "public", "draft_test.txt")  # never approved

    engineer = client.get("/api/access/summary", headers=ENGINEER)
    assert engineer.status_code == 200, engineer.text
    shelves = {shelf["code"]: shelf["documents"] for shelf in engineer.json()["departments"]}

    # HR is listed (it owns an approved document) but shows nothing;
    # the pending public draft is not listed at all.
    assert set(shelves) == {"TECH", "HR"}
    assert [item["id"] for item in shelves["TECH"]] == [runbook]
    assert shelves["HR"] == []
    # Approved but not indexed yet, so not searchable.
    assert engineer.json()["searchable_count"] == 0

    ceo = client.get("/api/access/summary", headers=ADMIN).json()
    ceo_ids = {item["id"] for shelf in ceo["departments"] for item in shelf["documents"]}
    assert ceo_ids == {runbook, salaries}

    assert client.get("/api/access/summary", headers={"X-User-Email": "nobody@example.com"}).status_code == 401
