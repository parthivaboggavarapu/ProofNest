"""Embedding generation service supporting explicit configured providers (e.g., OpenRouter)."""

import math
from typing import List, Dict, Any, Optional
import numpy as np
import httpx
from app.config import settings
from app.utils.security import redact_secrets


class EmbeddingUnavailableError(RuntimeError):
    """Raised when embeddings are disabled or not configured."""


class EmbeddingService:
    """Service for generating validated vector embeddings and computing cosine similarity."""

    def __init__(self):
        self.provider = (settings.EMBEDDING_PROVIDER or "disabled").lower().strip()
        self.model_name = (settings.EMBEDDING_MODEL or "").strip()

    def is_configured(self) -> bool:
        if self.provider == "openrouter":
            return bool(settings.EMBEDDING_API_KEY or settings.OPENROUTER_API_KEY)
        return False

    @staticmethod
    def _validate_vectors(vectors: List[List[float]]) -> int:
        if not vectors or not isinstance(vectors, list):
            raise RuntimeError("Embedding provider returned no vectors.")

        expected_dim = len(vectors[0])
        if expected_dim <= 0:
            raise RuntimeError("Embedding provider returned empty vectors.")

        for idx, vec in enumerate(vectors):
            if not isinstance(vec, list) or len(vec) != expected_dim:
                raise RuntimeError(
                    f"Embedding dimension mismatch at index {idx}: expected {expected_dim}."
                )
            for val in vec:
                if not isinstance(val, (int, float)) or math.isnan(val) or math.isinf(val):
                    raise RuntimeError(
                        f"Invalid non-finite embedding value at index {idx}."
                    )

        return expected_dim

    def generate_openrouter_embeddings(
        self, texts: List[str], user_api_key: Optional[str] = None
    ) -> Dict[str, Any]:
        """Calls OpenRouter embeddings endpoint using request-scoped user key and validates output."""
        api_key = (user_api_key or settings.EMBEDDING_API_KEY or "").strip()
        if not api_key:
            raise EmbeddingUnavailableError(
                "OpenRouter embeddings require a user-supplied OpenRouter API key."
            )

        model = self.model_name or "baai/bge-large-en-v1.5"
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": model,
            "input": texts if len(texts) > 1 else texts[0],
        }

        try:
            with httpx.Client(timeout=settings.OPENROUTER_TIMEOUT_SECONDS) as client:
                response = client.post(
                    f"{settings.OPENROUTER_BASE_URL.rstrip('/')}/embeddings",
                    headers=headers,
                    json=payload,
                )
        except httpx.TimeoutException as exc:
            raise RuntimeError("Embedding provider request timed out.") from exc
        except httpx.RequestError as exc:
            raise RuntimeError(
                f"Embedding provider request failed: {redact_secrets(str(exc))}"
            ) from exc

        if response.status_code != 200:
            error_body = redact_secrets(response.text[:200])
            raise RuntimeError(
                f"OpenRouter embedding failed ({response.status_code}): {error_body}"
            )

        data = response.json().get("data", [])
        if not data or len(data) != len(texts):
            raise RuntimeError("Incomplete embedding data received from OpenRouter.")

        embeddings = [[float(v) for v in item["embedding"]] for item in data]
        dim = self._validate_vectors(embeddings)
        return {"embeddings": embeddings, "dimensions": dim, "model": model}

    def embed_texts(
        self, texts: List[str], user_api_key: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Generates embeddings using the configured genuine provider.
        Raises EmbeddingUnavailableError if embeddings are disabled or unconfigured.
        """
        if not texts:
            if not self.is_configured() and not user_api_key:
                raise EmbeddingUnavailableError(
                    "Embeddings are disabled. Configure EMBEDDING_PROVIDER=openrouter and an API key to enable."
                )
            return {"embeddings": [], "dimensions": 0, "model": self.model_name}

        provider = (self.provider or "disabled").lower().strip()
        if provider in ("disabled", "none", ""):
            raise EmbeddingUnavailableError(
                "Embeddings are disabled on this deployment. Configure EMBEDDING_PROVIDER=openrouter and an API key to enable."
            )

        if provider == "openrouter":
            return self.generate_openrouter_embeddings(texts, user_api_key=user_api_key)

        raise EmbeddingUnavailableError(
            f"Embeddings are disabled or unavailable for provider '{provider}'. Configure EMBEDDING_PROVIDER=openrouter and an API key to enable."
        )

    @staticmethod
    def cosine_similarity(v1: List[float], v2: List[float]) -> float:
        """Computes cosine similarity between two numeric vectors with dimension validation."""
        if len(v1) != len(v2):
            raise ValueError(
                f"Vector dimension mismatch: vector 1 has {len(v1)} dims, vector 2 has {len(v2)} dims."
            )

        a = np.array(v1, dtype=np.float32)
        b = np.array(v2, dtype=np.float32)

        norm_a = np.linalg.norm(a)
        norm_b = np.linalg.norm(b)

        if norm_a < 1e-9 or norm_b < 1e-9:
            return 0.0

        similarity = float(np.dot(a, b) / (norm_a * norm_b))
        return round(max(-1.0, min(1.0, similarity)), 4)

    def search_similar_documents(
        self,
        query: str,
        documents: List[str],
        top_k: int = 5,
        user_api_key: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Ranks a list of candidate documents against a search query using cosine similarity."""
        if not query or not documents:
            return []

        all_texts = [query] + documents
        emb_res = self.embed_texts(all_texts, user_api_key=user_api_key)
        all_vecs = emb_res["embeddings"]

        query_vec = all_vecs[0]
        doc_vecs = all_vecs[1:]

        scored = []
        for idx, doc in enumerate(documents):
            score = self.cosine_similarity(query_vec, doc_vecs[idx])
            scored.append({"document": doc, "index": idx, "score": score})

        scored.sort(key=lambda x: x["score"], reverse=True)
        return scored[:top_k]


embedding_service = EmbeddingService()
