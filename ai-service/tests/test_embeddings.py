"""Tests for embeddings generation, vector dimensions, and cosine similarity ranking."""

import math
import pytest
from app.services.embedding_service import embedding_service


def test_embedding_dimensions():
    texts = ["Invoice for Apple MacBook Pro laptop", "Supermarket grocery receipt"]
    res = embedding_service.embed_texts(texts)
    assert res["dimensions"] == 384
    assert len(res["embeddings"]) == 2
    for emb in res["embeddings"]:
        assert len(emb) == 384
        # Verify finite numerical values
        for val in emb:
            assert isinstance(val, float)
            assert not math.isnan(val)
            assert not math.isinf(val)


def test_cosine_similarity_calculation():
    # Orthogonal vectors -> 0.0
    v1 = [1.0, 0.0, 0.0]
    v2 = [0.0, 1.0, 0.0]
    assert embedding_service.cosine_similarity(v1, v2) == 0.0

    # Identical vectors -> 1.0
    assert embedding_service.cosine_similarity(v1, v1) == 1.0

    # Opposite vectors -> -1.0
    v3 = [-1.0, 0.0, 0.0]
    assert embedding_service.cosine_similarity(v1, v3) == -1.0


def test_cosine_similarity_dimension_mismatch():
    v1 = [1.0, 2.0]
    v2 = [1.0, 2.0, 3.0]
    with pytest.raises(ValueError, match="Vector dimension mismatch"):
        embedding_service.cosine_similarity(v1, v2)


def test_semantic_search_ranking():
    query = "laptop computer warranty repair"
    documents = [
        "Receipt for fresh organic apples and milk from grocery",
        "Dell Inspiron Laptop purchase invoice and warranty documentation",
        "Utility bill for monthly residential water consumption"
    ]
    results = embedding_service.search_similar_documents(query, documents, top_k=3)
    assert len(results) == 3
    # Top result should be the laptop invoice document
    top_doc = results[0]["document"]
    assert "Laptop" in top_doc or "warranty" in top_doc
    assert results[0]["score"] > results[2]["score"]
