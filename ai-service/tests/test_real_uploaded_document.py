"""Tests executing extraction and chat verification against the actual user-uploaded invoice."""

import os
import pytest
from pathlib import Path

REAL_DOC_PATH = Path("tests/fixtures/manual/WhatsApp_Image_2026-11-24_at_8.46.57_PM.pdf")


@pytest.mark.skipif(not REAL_DOC_PATH.exists(), reason="Real test document not present in manual fixtures")
def test_real_uploaded_invoice_end_to_end(client):
    """
    Executes the full pipeline against WhatsApp_Image_2026-11-24_at_8.46.57_PM.pdf.
    Verifies:
    1. Detection as RECEIPT
    2. Merchant: INFINITY TECHNOLOGIES
    3. Receipt Number: 1066
    4. Date: 2022-05-21
    5. Amount: 8500.0 INR
    6. Additional data: brand Haier, GSTIN, phone, address, terms and conditions
    7. Full text and pages preservation
    8. Review flag set due to faint handwritten fields
    """
    with open(REAL_DOC_PATH, "rb") as f:
        file_bytes = f.read()

    files = {"file": ("WhatsApp_Image_2026-11-24_at_8.46.57_PM.pdf", file_bytes, "application/pdf")}
    res = client.post("/ai/extract", files=files)
    assert res.status_code == 200

    data = res.json()
    assert data["success"] is True
    assert data["document_type"] == "RECEIPT"

    # Predefined structured fields
    ext = data["extracted_data"]
    assert "INFINITY TECHNOLOGIES" in ext["merchant"].upper()
    assert ext["receipt_number"] == "1066"
    assert ext["transaction_date"] == "2022-05-21"
    assert ext["amount"] == 8500.0
    assert ext["currency"] == "INR"

    # Additional metadata outside predefined schema
    add = data["additional_data"]
    assert add.get("brand") == "Haier"
    assert add.get("gstin") == "37AGPPV3641K1ZO"
    assert any("7569404568" in p for p in add.get("contact_numbers", []))
    assert any(k in add.get("merchant_address", "").upper() for k in ("TENALI", "AMARAVATHI", "31-13-14"))
    assert len(add.get("terms_and_conditions", [])) >= 1

    # Full text and page-by-page preservation
    assert len(data["full_text"]) > 100
    assert len(data["pages"]) >= 1
    assert data["pages"][0]["page_number"] == 1
    assert "INFINITY TECHNOLOGIES" in data["pages"][0]["text"]

    # Faint handwritten blue ink correctly flags human review
    assert data["requires_review"] is True


@pytest.mark.skipif(not REAL_DOC_PATH.exists(), reason="Real test document not present in manual fixtures")
def test_real_uploaded_invoice_chat_qa(client):
    """Verifies that the chatbot answers document-grounded questions about the real invoice."""
    with open(REAL_DOC_PATH, "rb") as f:
        file_bytes = f.read()

    files = {"file": ("WhatsApp_Image_2026-11-24_at_8.46.57_PM.pdf", file_bytes, "application/pdf")}
    extract_res = client.post("/ai/extract", files=files)
    doc_context = extract_res.json()

    # Test Q1: Who issued this receipt?
    q1_res = client.post("/ai/chat", json={
        "message": "Who issued this receipt?",
        "document_context": doc_context
    })
    assert q1_res.status_code == 200
    assert "INFINITY TECHNOLOGIES" in q1_res.json()["reply"]

    # Test Q2: What is the receipt number?
    q2_res = client.post("/ai/chat", json={
        "message": "What is the receipt number?",
        "document_context": doc_context
    })
    assert q2_res.status_code == 200
    assert "1066" in q2_res.json()["reply"]

    # Test Q3: What is the total amount?
    q3_res = client.post("/ai/chat", json={
        "message": "What is the total amount?",
        "document_context": doc_context
    })
    assert q3_res.status_code == 200
    assert "8,500" in q3_res.json()["reply"] or "8500" in q3_res.json()["reply"]

    # Test Q4: What date is on the receipt?
    q4_res = client.post("/ai/chat", json={
        "message": "What date is written on the receipt?",
        "document_context": doc_context
    })
    assert q4_res.status_code == 200
    assert "2022-05-21" in q4_res.json()["reply"] or "21/05" in q4_res.json()["reply"]
