"""
Shared-password sign-in for hosted demos.

When APP_PASSWORD is set, every /api route except the sign-in routes needs a
session cookie, which the server issues after the right password. Who you are
inside the app is still the demo identity menu (X-User-Email); the password
only keeps strangers out of the whole app.

When APP_PASSWORD is unset, sign-in is off and the app behaves as before.
That is for local development only: on Render (which always sets RENDER=true)
or with REQUIRE_LOGIN=true, the server refuses to start without a password.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import secrets
import time
from collections import deque
from functools import lru_cache
from pathlib import Path
from threading import Lock

from dotenv import dotenv_values
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


COOKIE_NAME = "securerag_session"
SESSION_SECONDS = 7 * 24 * 60 * 60

# Sign-in routes have to work before you are signed in.
OPEN_API_PATHS = {
    "/api/auth/session",
    "/api/auth/login",
    "/api/auth/logout",
}

LOGIN_REQUIRED_CODE = "login_required"

# Failed passwords allowed per client address before it has to wait.
MAX_FAILURES = 10
FAILURE_WINDOW_SECONDS = 10 * 60
_MAX_TRACKED_CLIENTS = 10_000

# Used when SESSION_SECRET isn't set: sessions then end when the server restarts.
_PROCESS_SECRET = secrets.token_bytes(32)

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


@lru_cache(maxsize=1)
def _env_file_values() -> dict[str, str | None]:
    return dict(dotenv_values(ENV_FILE)) if ENV_FILE.is_file() else {}


def _setting(name: str) -> str:
    """
    A real environment variable (Render's) wins; otherwise the project's .env,
    where the Groq keys live too. Only these sign-in keys are read from it, so
    nothing else in .env changes meaning. A blank value means unset.
    """

    return os.getenv(name) or _env_file_values().get(name) or ""


def app_password() -> str:
    return _setting("APP_PASSWORD")


def login_required() -> bool:
    return bool(app_password())


def login_must_be_configured() -> bool:
    def on(name: str) -> bool:
        return _setting(name).strip().lower() in {"1", "true", "yes"}

    return on("REQUIRE_LOGIN") or on("RENDER")


def check_configuration() -> None:
    """Fail closed: a hosted copy must never start without a password."""

    if login_must_be_configured() and not login_required():
        raise RuntimeError(
            "This copy is hosted (RENDER or REQUIRE_LOGIN is set) but "
            "APP_PASSWORD is empty. Set APP_PASSWORD so the app isn't open "
            "to anyone with the link."
        )


def _signing_key() -> bytes:
    secret = _setting("SESSION_SECRET").encode() or _PROCESS_SECRET
    # Mixing in the password means changing it signs everyone out.
    return hmac.new(
        secret,
        b"securerag-session:" + app_password().encode(),
        hashlib.sha256,
    ).digest()


def _sign(payload: str) -> str:
    digest = hmac.new(_signing_key(), payload.encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


def issue_token(now: float | None = None) -> str:
    expires = int((now if now is not None else time.time()) + SESSION_SECONDS)
    payload = f"{expires}.{secrets.token_urlsafe(12)}"
    return f"{payload}.{_sign(payload)}"


def token_is_valid(token: str | None, now: float | None = None) -> bool:
    if not token or not login_required():
        return False

    payload, _, signature = token.rpartition(".")
    expires_text, _, nonce = payload.partition(".")

    if not (expires_text.isdigit() and nonce and signature):
        return False

    if not hmac.compare_digest(signature, _sign(payload)):
        return False

    return int(expires_text) > (now if now is not None else time.time())


def password_matches(candidate: str) -> bool:
    expected = app_password()
    return bool(expected) and hmac.compare_digest(
        candidate.encode(),
        expected.encode(),
    )


def is_signed_in(request: Request) -> bool:
    return token_is_valid(request.cookies.get(COOKIE_NAME))


def client_address(request: Request) -> str:
    return request.client.host if request.client else "unknown"


class FailedSignIns:
    """Counts wrong passwords per client address over a sliding window."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._failures: dict[str, deque[float]] = {}

    def _recent(self, client: str, now: float) -> deque[float]:
        times = self._failures.setdefault(client, deque())
        while times and times[0] <= now - FAILURE_WINDOW_SECONDS:
            times.popleft()
        return times

    def retry_after(self, client: str, now: float | None = None) -> int:
        """Seconds this client must wait, or 0 if it may try now."""

        now = now if now is not None else time.time()
        with self._lock:
            times = self._recent(client, now)
            if len(times) < MAX_FAILURES:
                return 0
            return max(1, int(times[0] + FAILURE_WINDOW_SECONDS - now) + 1)

    def record_failure(self, client: str, now: float | None = None) -> None:
        now = now if now is not None else time.time()
        with self._lock:
            if client not in self._failures and len(self._failures) >= _MAX_TRACKED_CLIENTS:
                # Forget the client whose last failure is oldest.
                oldest = min(self._failures, key=lambda key: self._failures[key][-1] if self._failures[key] else 0)
                del self._failures[oldest]
            self._recent(client, now).append(now)

    def clear(self, client: str) -> None:
        with self._lock:
            self._failures.pop(client, None)


failed_sign_ins = FailedSignIns()


def install_sign_in(app: FastAPI) -> None:
    """
    Guard every /api route behind the session cookie. Add this before CORS so
    CORS stays outermost and the 401 still carries CORS headers.
    """

    @app.middleware("http")
    async def require_sign_in(request: Request, call_next):
        path = request.url.path

        if (
            request.method == "OPTIONS"
            or not path.startswith("/api/")
            or path in OPEN_API_PATHS
            or not login_required()
            or is_signed_in(request)
        ):
            return await call_next(request)

        return JSONResponse(
            {
                "detail": "Sign in to continue.",
                "code": LOGIN_REQUIRED_CODE,
            },
            status_code=401,
        )
