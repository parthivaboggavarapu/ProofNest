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


def test_api_embeddings_disabled_returns_503(client):
    payload = {"texts": ["Document chunk 1", "Document chunk 2"]}
    res = client.post("/ai/embeddings", json=payload)
    assert res.status_code == 503
    assert "disabled" in res.json()["detail"].lower()


def test_api_similarity_disabled_returns_503(client):
    payload = {
        "query": "phone repair invoice",
        "documents": ["grocery receipt", "iPhone repair bill at Apple Store", "water bill"],
        "top_k": 2
    }
    res = client.post("/ai/similarity", json=payload)
    assert res.status_code == 503
    assert "disabled" in res.json()["detail"].lower()


def test_api_key_enforced_when_configured(client, monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "AI_SERVICE_API_KEY", "super-secret-service-key")

    res_missing = client.post("/ai/classify", json={"text": "Invoice #123"})
    assert res_missing.status_code == 401

    res_wrong = client.post(
        "/ai/classify",
        json={"text": "Invoice #123"},
        headers={"X-API-Key": "wrong-key"},
    )
    assert res_wrong.status_code == 401

    res_ok = client.post(
        "/ai/classify",
        json={"text": "Invoice #123 Total $50"},
        headers={"X-API-Key": "super-secret-service-key"},
    )
    assert res_ok.status_code == 200


def test_api_key_fail_closed_in_production_without_key(client, monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "AI_SERVICE_API_KEY", None)

    res = client.post("/ai/classify", json={"text": "Invoice #123"})
    assert res.status_code == 503


def test_byok_request_scoped_isolation_concurrent_users(client, monkeypatch):
    import asyncio
    from concurrent.futures import ThreadPoolExecutor
    from app.services.openrouter_service import openrouter_service

    seen_keys = []

    def fake_completion(messages, temperature=0.1, max_tokens=1200, response_format=None, api_key=None):
        seen_keys.append(api_key)
        return {
            "success": True,
            "content": f"Reply using key suffix {api_key[-4:]}",
            "error": None,
        }

    monkeypatch.setattr(openrouter_service, "generate_chat_completion", fake_completion)

    def send_chat(user_key, msg):
        return client.post(
            "/ai/chat",
            json={"message": msg},
            headers={"X-User-OpenRouter-Key": user_key},
        )

    with ThreadPoolExecutor(max_workers=4) as pool:
        f1 = pool.submit(send_chat, "sk-or-v1-userA-secret-1111", "Hello A")
        f2 = pool.submit(send_chat, "sk-or-v1-userB-secret-2222", "Hello B")
        r1 = f1.result()
        r2 = f2.result()

    assert r1.status_code == 200
    assert r2.status_code == 200
    assert "1111" in r1.json()["reply"]
    assert "2222" in r2.json()["reply"]
    assert "sk-or-v1-userA-secret-1111" in seen_keys
    assert "sk-or-v1-userB-secret-2222" in seen_keys


def test_api_classify_file(client, sample_invoice_pdf):
    files = {"file": ("invoice.pdf", sample_invoice_pdf, "application/pdf")}
    res = client.post("/ai/classify", files=files)
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert data["document_type"] == "INVOICE"


@pytest.mark.asyncio
async def test_health_remains_responsive_during_slow_extraction(monkeypatch, sample_invoice_pdf):
    import asyncio
    import time
    import httpx
    from app.main import app
    from app.services.extraction_service import extraction_service

    original_pipeline = extraction_service.process_file_pipeline

    def slow_pipeline(*args, **kwargs):
        time.sleep(0.8)
        return original_pipeline(*args, **kwargs)

    monkeypatch.setattr(extraction_service, "process_file_pipeline", slow_pipeline)

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
        extract_task = asyncio.create_task(
            ac.post(
                "/ai/extract",
                files={"file": ("invoice.pdf", sample_invoice_pdf, "application/pdf")},
            )
        )
        await asyncio.sleep(0.1)

        health_start = time.perf_counter()
        health_res = await ac.get("/health")
        health_elapsed = time.perf_counter() - health_start

        extract_res = await extract_task

    assert health_res.status_code == 200
    assert health_res.json()["status"] == "ok"
    assert health_elapsed < 0.4, f"/health was blocked for {health_elapsed:.3f}s"
    assert extract_res.status_code == 200
    assert extract_res.json()["success"] is True
