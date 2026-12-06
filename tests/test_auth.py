from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.testclient import TestClient

from app.api.auth import router as auth_router
from app.auth import session
from app.auth.session import COOKIE_NAME, LOGIN_REQUIRED_CODE, install_sign_in


PASSWORD = "correct horse battery staple"


@pytest.fixture(autouse=True)
def clean_state(monkeypatch: pytest.MonkeyPatch):
    for name in ("APP_PASSWORD", "SESSION_SECRET", "REQUIRE_LOGIN", "RENDER"):
        monkeypatch.delenv(name, raising=False)
    # Ignore the developer's real .env.
    monkeypatch.setattr(session, "_env_file_values", lambda: {})
    fresh = session.FailedSignIns()
    monkeypatch.setattr(session, "failed_sign_ins", fresh)
    # The router imported the instance by name, so swap it there too.
    monkeypatch.setattr("app.api.auth.failed_sign_ins", fresh)


def make_client() -> TestClient:
    app = FastAPI()
    install_sign_in(app)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://127.0.0.1:5173"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(auth_router)

    @app.get("/api/ping")
    def ping():
        return {"ok": True}

    @app.get("/health")
    def health():
        return {"status": "ok"}

    return TestClient(app)


def sign_in(client: TestClient, password: str = PASSWORD):
    return client.post("/api/auth/login", json={"password": password})


def test_without_a_password_the_app_stays_open(monkeypatch: pytest.MonkeyPatch):
    client = make_client()

    assert client.get("/api/ping").status_code == 200
    assert client.get("/api/auth/session").json() == {"required": False, "signed_in": False}
    assert sign_in(client, "anything").status_code == 400


def test_a_password_guards_every_api_route_but_sign_in(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("APP_PASSWORD", PASSWORD)
    client = make_client()

    blocked = client.get("/api/ping")
    assert blocked.status_code == 401
    assert blocked.json()["code"] == LOGIN_REQUIRED_CODE
    assert client.get("/health").status_code == 200
    assert client.get("/api/auth/session").json() == {"required": True, "signed_in": False}


def test_the_right_password_sets_an_http_only_cookie_that_opens_the_api(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("APP_PASSWORD", PASSWORD)
    client = make_client()

    response = sign_in(client)

    assert response.status_code == 204
    cookie = response.headers["set-cookie"]
    assert cookie.startswith(f"{COOKIE_NAME}=")
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie
    assert client.get("/api/ping").status_code == 200
    assert client.get("/api/auth/session").json() == {"required": True, "signed_in": True}


def test_a_wrong_password_is_refused_and_sets_no_cookie(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("APP_PASSWORD", PASSWORD)
    client = make_client()

    response = sign_in(client, "wrong")

    assert response.status_code == 401
    assert "code" not in response.json()
    assert "set-cookie" not in response.headers
    assert client.get("/api/ping").status_code == 401


def test_sign_out_clears_the_session(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("APP_PASSWORD", PASSWORD)
    client = make_client()
    sign_in(client)

    assert client.post("/api/auth/logout").status_code == 204
    assert client.get("/api/ping").status_code == 401


def test_changing_the_password_signs_everyone_out(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("APP_PASSWORD", PASSWORD)
    monkeypatch.setenv("SESSION_SECRET", "fixed-secret")
    client = make_client()
    sign_in(client)

    monkeypatch.setenv("APP_PASSWORD", "a new password")

    assert client.get("/api/ping").status_code == 401


def test_the_password_can_come_from_the_env_file(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(session, "_env_file_values", lambda: {"APP_PASSWORD": "from-file"})

    assert session.login_required()
    assert session.password_matches("from-file")

    # A real environment variable (as on Render) wins over the file.
    monkeypatch.setenv("APP_PASSWORD", PASSWORD)
    assert session.password_matches(PASSWORD)
    assert not session.password_matches("from-file")


def test_forged_and_expired_tokens_are_rejected(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("APP_PASSWORD", PASSWORD)
    token = session.issue_token(now=1_000)
    expires, nonce, signature = token.split(".")

    assert session.token_is_valid(token, now=1_001)
    assert not session.token_is_valid(token, now=1_000 + session.SESSION_SECONDS + 1)
    assert not session.token_is_valid(f"{int(expires) + 999}.{nonce}.{signature}", now=1_001)
    assert not session.token_is_valid("not-a-token", now=1_001)
    assert not session.token_is_valid("", now=1_001)


def test_too_many_wrong_passwords_must_wait(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("APP_PASSWORD", PASSWORD)
    client = make_client()

    for _ in range(session.MAX_FAILURES):
        assert sign_in(client, "wrong").status_code == 401

    # Even the right password waits once the limit is hit.
    locked = sign_in(client)
    assert locked.status_code == 429
    assert int(locked.headers["retry-after"]) > 0


def test_the_wait_ends_after_the_window():
    tracker = session.FailedSignIns()
    for second in range(session.MAX_FAILURES):
        tracker.record_failure("1.2.3.4", now=second)

    assert tracker.retry_after("1.2.3.4", now=session.MAX_FAILURES) > 0
    assert tracker.retry_after("1.2.3.4", now=session.FAILURE_WINDOW_SECONDS + 1) == 0
    assert tracker.retry_after("5.6.7.8", now=session.MAX_FAILURES) == 0


@pytest.mark.parametrize("flag", ["REQUIRE_LOGIN", "RENDER"])
def test_a_hosted_copy_refuses_to_start_without_a_password(monkeypatch: pytest.MonkeyPatch, flag: str):
    session.check_configuration()  # Local development: no flag, no password, fine.

    monkeypatch.setenv(flag, "true")

    with pytest.raises(RuntimeError, match="APP_PASSWORD"):
        session.check_configuration()

    monkeypatch.setenv("APP_PASSWORD", PASSWORD)
    session.check_configuration()


def test_a_blocked_cross_origin_request_still_gets_cors_headers(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("APP_PASSWORD", PASSWORD)
    client = make_client()

    response = client.get("/api/ping", headers={"Origin": "http://127.0.0.1:5173"})

    assert response.status_code == 401
    assert response.headers["access-control-allow-origin"] == "http://127.0.0.1:5173"


def test_the_real_app_is_guarded(monkeypatch: pytest.MonkeyPatch):
    from app.main import app

    monkeypatch.setenv("APP_PASSWORD", PASSWORD)
    client = TestClient(app)

    response = client.get("/api/documents/policy-options", headers={"X-User-Email": "ceo@example.com"})

    assert response.status_code == 401
    assert response.json()["code"] == LOGIN_REQUIRED_CODE
    assert client.get("/health").status_code == 200
