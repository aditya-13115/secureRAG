from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api import chat as chat_api
from app.db.database import get_db
from app.db.models import Base, Department, Role, User
from app.llm import service as service_module
from app.llm.client import AsyncLLMClient
from app.llm.config import LLMSettings


@pytest.fixture
def chat_client(tmp_path: Path) -> TestClient:
    engine = create_engine(
        f"sqlite:///{tmp_path / 'chat.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(engine)
    Session = sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )

    with Session() as db:
        technology = Department(code="TECH", name="Technology")
        engineer_role = Role(
            code="ENGINEER",
            name="Engineer",
            is_global_access=False,
        )
        db.add_all([technology, engineer_role])
        db.flush()
        db.add(
            User(
                employee_code="ME-ENG",
                email="engineer@example.com",
                full_name="Engineer User",
                role=engineer_role,
                department=technology,
                is_active=True,
            )
        )
        db.commit()

    app = FastAPI()
    app.include_router(chat_api.router)

    def override_db():
        session = Session()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_db

    # No `with`: startup hooks (ingestion worker) must not run in tests.
    return TestClient(app)


def test_chat_without_groq_key_returns_503_with_readable_detail(
    chat_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Never read the developer's real .env or environment keys.
    monkeypatch.delenv("GROQ_API_KEYS", raising=False)
    monkeypatch.delenv("GROQ_API_KEY", raising=False)

    def keyless_settings() -> LLMSettings:
        return LLMSettings(_env_file=None)

    # Skip loading the embedding model; the key check is what is under test.
    monkeypatch.setattr(service_module, "SecureRetriever", lambda: object())
    monkeypatch.setattr(service_module, "get_llm_settings", keyless_settings)
    monkeypatch.setattr(
        service_module,
        "get_llm_client",
        lambda: AsyncLLMClient(settings=keyless_settings()),
    )

    response = chat_client.post(
        "/api/chat",
        json={"query": "What is on the technology roadmap?"},
        headers={"X-User-Email": "engineer@example.com"},
    )

    assert response.status_code == 503
    assert response.headers["content-type"].startswith("application/json")
    assert "no Groq API key" in response.json()["detail"]


def test_chat_unknown_user_is_rejected(chat_client: TestClient) -> None:
    response = chat_client.post(
        "/api/chat",
        json={"query": "Hello"},
        headers={"X-User-Email": "nobody@example.com"},
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Unknown user."
