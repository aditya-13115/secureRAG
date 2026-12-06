"""
Rebuild the search indexes (Chroma and BM25) for every document the database
lists as INDEXED, from the files in data/documents. Document statuses in the
database are left as they are.

The indexes aren't in git, so a fresh checkout or a hosted build runs this
once before search can find anything:

    uv run python scripts/build_indexes.py

It also downloads the embedding model into data/models on first run.
Exits with status 1 if any document can't be indexed.
"""

from __future__ import annotations

import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from sqlalchemy import select  # noqa: E402

from app.console import make_console_output_safe  # noqa: E402
from app.db.database import SessionLocal, init_db  # noqa: E402
from app.db.models import Document  # noqa: E402
from app.retrieval.bm25 import BM25Retriever  # noqa: E402
from app.retrieval.embeddings import get_embedding_model  # noqa: E402
from app.retrieval.indexer import write_document_index  # noqa: E402
from app.retrieval.vector_store import ChromaVectorStore  # noqa: E402


def main() -> int:
    make_console_output_safe()
    init_db()

    embedding_model = get_embedding_model()
    vector_store = ChromaVectorStore()
    bm25_store = BM25Retriever()

    failures: list[str] = []
    chunks = 0

    with SessionLocal() as db:
        documents = (
            db.execute(
                select(Document)
                .where(Document.status == "INDEXED")
                .order_by(Document.id)
            )
            .scalars()
            .all()
        )

        for document in documents:
            try:
                count = write_document_index(
                    document,
                    embedding_model,
                    vector_store,
                    bm25_store,
                )
            except Exception as error:  # Reported below and fails the run.
                failures.append(f"{document.relative_path}: {error}")
                continue

            chunks += count
            print(f"  {document.relative_path}: {count} chunks")

    print(
        f"Indexed {len(documents) - len(failures)} of {len(documents)} documents, "
        f"{chunks} chunks. Search index now holds {vector_store.count()} chunks."
    )

    if failures:
        print("Could not index:", file=sys.stderr)
        for failure in failures:
            print(f"  {failure}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
