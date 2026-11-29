"""Tests for FastAPI HTTP routes using TestClient."""

import io
import pytest


def test_api_health_check(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_api_extract_pdf(client, sample_invoice_pdf):
    files = {"file": ("invoice.pdf", sample_invoice_pdf, "application/pdf")}
    res = client.post("/ai/extract", files=files)
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert "extracted_data" in data
    assert "warnings" in data
    assert "errors" in data


def test_api_extract_image_receipt(client, sample_receipt_image):
    files = {"file": ("receipt.png", sample_receipt_image, "image/png")}
    res = client.post("/ai/extract", files=files)
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert data["document_type"] in ("RECEIPT", "INVOICE", "OTHER")


def test_api_classify_text(client):
    payload = {"text": "Electricity Utility Bill Account #9921 Due Date 2024-05-15 Amount: $50"}
    res = client.post("/ai/classify", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert data["document_type"] == "BILL"


def test_api_validate_data(client):
    payload = {
        "document_type": "INVOICE",
        "data": {
            "merchant": "Target",
            "purchase_date": "2024-03-01",
            "warranty_duration": "12 months",
            "purchase_amount": "$450.00",
            "currency": "$"
        }
    }
    res = client.post("/ai/validate", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    val = data["validated_data"]
    assert val["purchase_amount"] == 450.00
    assert val["currency"] == "USD"
    assert val["warranty_duration_months"] == 12
    assert val["calculated_expiry_date"] == "2025-03-01"


def test_api_embeddings(client):
    payload = {"texts": ["Document chunk 1", "Document chunk 2"]}
    res = client.post("/ai/embeddings", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert data["count"] == 2
    assert data["dimensions"] == 384
    assert len(data["embeddings"]) == 2


def test_api_similarity(client):
    payload = {
        "query": "phone repair invoice",
        "documents": ["grocery receipt", "iPhone repair bill at Apple Store", "water bill"],
        "top_k": 2
    }
    res = client.post("/ai/similarity", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert len(data["results"]) == 2
    assert "iPhone" in data["results"][0]["document"]
