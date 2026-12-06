import logging
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func, select

from app.api.access import router as access_router
from app.api.auth import router as auth_router
from app.auth.session import check_configuration, install_sign_in
from app.api.documents import router as documents_router
from app.api.evals import router as evals_router
from app.db.database import SessionLocal, init_db
from app.db.models import Document
from app.api.chat import router as chat_router
from app.console import make_console_output_safe
from app.ingestion.manager import get_ingestion_manager
from app.retrieval.vector_store import ChromaVectorStore
from fastapi.middleware.cors import CORSMiddleware


logger = logging.getLogger(__name__)

# Built website (npm run build). Served by this app when present, so a hosted
# copy is one service on one origin.
FRONTEND_DIST = Path(__file__).resolve().parents[1] / "frontend" / "dist"


app = FastAPI(
    title="Monk-E Second Brain",
    version="0.1.0",
)

# Before CORS, so CORS wraps it and its 401s still carry CORS headers.
install_sign_in(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173",
        "http://localhost:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def warn_if_search_index_is_empty() -> None:
    with SessionLocal() as db:
        indexed = db.scalar(
            select(func.count()).select_from(Document).where(Document.status == "INDEXED")
        )

    if indexed and ChromaVectorStore().count() == 0:
        logger.warning(
            "%s documents are marked INDEXED but the search index is empty, so "
            "search will find nothing. Run: uv run python scripts/build_indexes.py",
            indexed,
        )


@app.on_event("startup")
def startup():
    make_console_output_safe()
    check_configuration()
    init_db()
    warn_if_search_index_is_empty()
    get_ingestion_manager().start()


app.include_router(auth_router)

app.include_router(
    documents_router
)

app.include_router(chat_router)

app.include_router(access_router)

app.include_router(evals_router)


@app.on_event("shutdown")
def shutdown():
    get_ingestion_manager(start=False).stop()


@app.get("/health")
def health():
    return {
        "status": "ok",
    }


class FrontendFiles(StaticFiles):
    """Hashed build assets cache for a year; everything else revalidates."""

    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        # Windows hands over "assets\name.js".
        if path.replace("\\", "/").startswith("assets/"):
            response.headers.setdefault("Cache-Control", "public, max-age=31536000, immutable")
        else:
            response.headers.setdefault("Cache-Control", "no-cache")
        return response


# Last, so every API route above wins over the website.
if (FRONTEND_DIST / "index.html").is_file():
    app.mount("/", FrontendFiles(directory=FRONTEND_DIST, html=True), name="frontend")
