from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from chromadb.utils.embedding_functions import ONNXMiniLM_L6_V2


DEFAULT_MODEL = "sentence-transformers/all-MiniLM-L6-v2"

# Names accepted in EMBEDDING_MODEL. Only this one model ships as ONNX.
SUPPORTED_MODELS = {
    DEFAULT_MODEL,
    "all-MiniLM-L6-v2",
}

EMBEDDING_DIMENSION = 384

PROJECT_ROOT = Path(__file__).resolve().parents[2]

# Kept inside the project (and git-ignored) so a hosted build can download it
# once and the running service finds it in the same tree.
MODEL_DIR = PROJECT_ROOT / "data" / "models" / "all-MiniLM-L6-v2"


class _ProjectMiniLM(ONNXMiniLM_L6_V2):
    DOWNLOAD_PATH = MODEL_DIR


class EmbeddingModel:
    """
    all-MiniLM-L6-v2 run through ONNX Runtime (Chroma's build of the model).

    It gives the same vectors as the sentence-transformers version (cosine
    1.000000 on every indexed chunk) without PyTorch, so the backend fits in
    a 512 MB host.

    The exact same model must be used for:
        - document indexing
        - query embedding
    """

    def __init__(
        self,
        model_name: str | None = None,
    ) -> None:
        self.model_name = model_name or os.getenv(
            "EMBEDDING_MODEL",
            DEFAULT_MODEL,
        )

        if self.model_name not in SUPPORTED_MODELS:
            raise RuntimeError(
                f"EMBEDDING_MODEL={self.model_name!r} is not supported. "
                f"SecureRAG runs {DEFAULT_MODEL} through ONNX Runtime; "
                "unset EMBEDDING_MODEL to use it."
            )

        self._model = _ProjectMiniLM(
            preferred_providers=["CPUExecutionProvider"],
        )

        # Download (first run only) and load now, like the previous
        # SentenceTransformer did, so the first search isn't the slow one.
        self._model(["warm up"])

    @property
    def dimension(self) -> int:
        return EMBEDDING_DIMENSION

    def embed_documents(
        self,
        texts: list[str],
    ) -> list[list[float]]:
        if not texts:
            return []

        return [
            embedding.tolist()
            for embedding in self._model(texts)
        ]

    def embed_query(
        self,
        text: str,
    ) -> list[float]:
        if not text or not text.strip():
            raise ValueError(
                "Query text cannot be empty."
            )

        return self._model([text])[0].tolist()


def download_model() -> Path:
    """Fetch the ONNX model into data/models (used by the hosted build)."""

    _ProjectMiniLM(
        preferred_providers=["CPUExecutionProvider"],
    )(["warm up"])

    return MODEL_DIR


@lru_cache(maxsize=1)
def get_embedding_model() -> EmbeddingModel:
    """
    Singleton-style cache so the embedding model is
    loaded only once per Python process.
    """

    return EmbeddingModel()
