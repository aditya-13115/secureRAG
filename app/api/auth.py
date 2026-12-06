"""
Sign-in routes for the shared app password.

GET  /api/auth/session  Is sign-in on, and is this browser signed in?
POST /api/auth/login    Check the password and set the session cookie.
POST /api/auth/logout   Clear the session cookie.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request, Response, status

from app.auth.session import (
    COOKIE_NAME,
    SESSION_SECONDS,
    client_address,
    failed_sign_ins,
    is_signed_in,
    issue_token,
    login_required,
    password_matches,
)
from app.schemas.auth import LoginRequest, SessionStatus


router = APIRouter(
    prefix="/api/auth",
    tags=["Auth"],
)


@router.get("/session", response_model=SessionStatus)
def get_session(request: Request) -> SessionStatus:
    required = login_required()
    return SessionStatus(
        required=required,
        signed_in=required and is_signed_in(request),
    )


@router.post("/login", status_code=status.HTTP_204_NO_CONTENT)
def login(body: LoginRequest, request: Request, response: Response) -> Response:
    if not login_required():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sign-in is off because APP_PASSWORD isn't set.",
        )

    client = client_address(request)
    wait = failed_sign_ins.retry_after(client)

    if wait:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many wrong passwords. Try again in {max(1, round(wait / 60))} min.",
            headers={"Retry-After": str(wait)},
        )

    if not password_matches(body.password):
        failed_sign_ins.record_failure(client)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="That password isn't right.",
        )

    failed_sign_ins.clear(client)
    response.set_cookie(
        COOKIE_NAME,
        issue_token(),
        max_age=SESSION_SECONDS,
        httponly=True,
        secure=request.url.scheme == "https",
        samesite="lax",
        path="/",
    )
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request, response: Response) -> Response:
    response.delete_cookie(
        COOKIE_NAME,
        httponly=True,
        secure=request.url.scheme == "https",
        samesite="lax",
        path="/",
    )
    response.status_code = status.HTTP_204_NO_CONTENT
    return response
