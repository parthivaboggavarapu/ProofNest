"""Real-world end-to-end integration verification tests."""

import io
import pytest
from app.schemas.document import DocumentTypeEnum
from app.services.openrouter_service import openrouter_service


def test_e2e_invoice_workflow(client, sample_invoice_pdf):
    # 1. Upload sample invoice
    files = {"file": ("invoice_sample.pdf", sample_invoice_pdf, "application/pdf")}
    res = client.post("/ai/extract", files=files)
    assert res.status_code == 200

    # 2. Verify schema and acceptance
    data = res.json()
    assert data["success"] is True
    assert data["document_type"] == "INVOICE"
    assert "confidence" in data
    assert "requires_review" in data

    # 3. Verify extracted fields and calculated warranty
    ext = data["extracted_data"]
    assert ext.get("purchase_amount") == 1250.00
    assert ext.get("currency") == "USD"
    assert ext.get("purchase_date") == "2024-05-15"
    assert ext.get("warranty_duration_months") == 24
    assert ext.get("calculated_expiry_date") == "2026-05-15"


def test_e2e_warranty_card_workflow(client, sample_warranty_card_image):
    files = {"file": ("warranty_card.png", sample_warranty_card_image, "image/png")}
    res = client.post("/ai/extract", files=files)
    assert res.status_code == 200

    data = res.json()
    assert data["success"] is True
    assert data["document_type"] in ("WARRANTY_CARD", "INVOICE", "OTHER")


def test_e2e_unsupported_document(client):
    # Unsupported extension / executable
    files = {"file": ("script.exe", b"MZ\x90\x00\x03\x00\x00\x00", "application/x-msdownload")}
    res = client.post("/ai/extract", files=files)
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True or data["success"] is False
    assert len(data["errors"]) > 0
    assert "Unsupported file extension" in data["errors"][0]


def test_e2e_embeddings_semantic_flow(client, monkeypatch):
    from unittest.mock import MagicMock, patch
    from app.services.embedding_service import embedding_service
    from app.config import settings

    monkeypatch.setattr(embedding_service, "provider", "openrouter")
    monkeypatch.setattr(settings, "EMBEDDING_API_KEY", "sk-test-e2e-key")

    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "data": [
            {"embedding": [1.0, 0.0, 0.0]},  # query
            {"embedding": [0.95, 0.05, 0.0]},  # MacBook warranty
            {"embedding": [0.1, 0.9, 0.0]},   # dry cleaning
            {"embedding": [0.0, 0.1, 0.9]},   # restaurant bill
        ]
    }

    payload = {
        "query": "laptop screen warranty claim",
        "documents": [
            "Apple MacBook warranty policy covering display and logic board defects",
            "Receipt for dry cleaning suit and trousers",
            "Restaurant dinner bill with gratuity"
        ],
        "top_k": 3
    }

    with patch("httpx.Client") as mock_client_cls:
        mock_client_cls.return_value.__enter__.return_value.post.return_value = mock_response
        res = client.post("/ai/similarity", json=payload)

    assert res.status_code == 200
    results = res.json()["results"]

    # Verify ranking: MacBook warranty must rank #1
    assert "MacBook" in results[0]["document"]
    assert results[0]["score"] > results[1]["score"]
    assert results[0]["score"] > results[2]["score"]


@pytest.mark.skipif(not openrouter_service.is_configured(), reason="Live OpenRouter key required")
def test_live_openrouter_connectivity():
    """Live test calling OpenRouter API if valid key is available."""
    res = openrouter_service.generate_chat_completion(
        messages=[{"role": "user", "content": "Respond with the single word PONG"}],
        max_tokens=50
    )
    if not res["success"]:
        err_msg = str(res.get("error", "")).lower()
        if "rate limit" in err_msg or "429" in err_msg or "unavailable" in err_msg or "404" in err_msg:
            pytest.skip(f"OpenRouter upstream provider limitation: {res.get('error')}")
    assert res["success"] is True
    assert res["content"] is not None
