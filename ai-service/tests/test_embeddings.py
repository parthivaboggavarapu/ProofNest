"""Tests for embedding provider validation, disabled default, and cosine similarity."""

from unittest.mock import MagicMock, patch
import pytest
from app.services.embedding_service import EmbeddingService, EmbeddingUnavailableError


def test_embeddings_disabled_by_default():
    service = EmbeddingService()
    with pytest.raises(EmbeddingUnavailableError, match="disabled"):
        service.embed_texts(["Invoice for MacBook Pro"])


def test_openrouter_embeddings_validates_dimensions_and_values():
    service = EmbeddingService()
    service.provider = "openrouter"
    service.model_name = "baai/bge-large-en-v1.5"

    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "data": [
            {"embedding": [0.1, 0.2, 0.3]},
            {"embedding": [0.4, 0.5, 0.6]},
        ]
    }

    with patch("app.services.embedding_service.settings") as mock_settings, patch(
        "httpx.Client"
    ) as mock_client_cls:
        mock_settings.EMBEDDING_API_KEY = "sk-test-key"
        mock_settings.OPENROUTER_API_KEY = None
        mock_settings.OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1"
        mock_settings.OPENROUTER_TIMEOUT_SECONDS = 10.0
        mock_client_cls.return_value.__enter__.return_value.post.return_value = mock_response

        res = service.embed_texts(["text 1", "text 2"])
        assert res["dimensions"] == 3
        assert len(res["embeddings"]) == 2


def test_openrouter_embeddings_rejects_nan_values():
    service = EmbeddingService()
    with pytest.raises(RuntimeError, match="non-finite"):
        service._validate_vectors([[0.1, float("nan"), 0.3]])


def test_openrouter_embeddings_rejects_dimension_mismatch():
    service = EmbeddingService()
    with pytest.raises(RuntimeError, match="dimension mismatch"):
        service._validate_vectors([[0.1, 0.2], [0.1, 0.2, 0.3]])


def test_cosine_similarity_calculation():
    v1 = [1.0, 0.0, 0.0]
    v2 = [0.0, 1.0, 0.0]
    assert EmbeddingService.cosine_similarity(v1, v2) == 0.0
    assert EmbeddingService.cosine_similarity(v1, v1) == 1.0

    v3 = [-1.0, 0.0, 0.0]
    assert EmbeddingService.cosine_similarity(v1, v3) == -1.0


def test_cosine_similarity_dimension_mismatch():
    v1 = [1.0, 2.0]
    v2 = [1.0, 2.0, 3.0]
    with pytest.raises(ValueError, match="Vector dimension mismatch"):
        EmbeddingService.cosine_similarity(v1, v2)
