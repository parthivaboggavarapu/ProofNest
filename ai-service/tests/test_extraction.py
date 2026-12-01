"""Tests for information extraction across document types and null safety."""

import pytest
from app.services.extraction_service import extraction_service
from app.schemas.document import DocumentTypeEnum


def test_heuristic_invoice_extraction():
    text = "Best Buy Stores\nMacBook Pro 14\nInvoice #BB-8921\nDate: 2024-03-15\nTotal: $1999.00 USD"
    data = extraction_service.extract_with_heuristics(DocumentTypeEnum.INVOICE, text)
    assert data["merchant"] == "Best Buy Stores"
    assert data["invoice_number"] == "BB-8921"
    assert data["purchase_amount"] == 1999.00
    assert data["currency"] == "USD"
    # Unstated fields must be None (null in json)
    assert data["brand"] is None
    assert data["warranty_details"] is None


def test_heuristic_receipt_extraction():
    text = "SuperMart\nTransaction Date: 2024-04-10\nTotal Amount: $42.50\nCashier: 04"
    data = extraction_service.extract_with_heuristics(DocumentTypeEnum.RECEIPT, text)
    assert data["merchant"] == "SuperMart"
    assert data["amount"] == 42.50
    assert data["currency"] == "USD"


def test_heuristic_warranty_card_extraction():
    text = "Samsung Electronics\nGalaxy S24 Ultra\nWarranty Period: 24 Months\nPurchase Date: 2024-01-20"
    data = extraction_service.extract_with_heuristics(DocumentTypeEnum.WARRANTY_CARD, text)
    assert data["brand"] == "Samsung Electronics"
    assert data["product"] == "Galaxy S24 Ultra"
    assert "24" in data["warranty_duration"]


def test_heuristic_insurance_extraction():
    text = "Geico Insurance\nPolicy #POL-99214\nStart Date: 2024-01-01\nExpiry: 2025-01-01"
    data = extraction_service.extract_with_heuristics(DocumentTypeEnum.INSURANCE, text)
    assert data["provider"] == "Geico Insurance"
    assert data["policy_number"] == "POL-99214"


def test_heuristic_bill_extraction():
    text = "City Water Works\nBill Date: 2024-06-01\nDue Date: 2024-06-25\nAmount Due: $65.20"
    data = extraction_service.extract_with_heuristics(DocumentTypeEnum.BILL, text)
    assert data["provider"] == "City Water Works"
    assert data["amount"] == 65.20


def test_mocked_llm_invoice_extraction(mock_openrouter_invoice):
    res = extraction_service.extract_document_entities(
        DocumentTypeEnum.INVOICE,
        "Acme Store invoice for UltraBook Pro 15",
        user_api_key="sk-or-v1-test-user-key-123456"
    )
    extracted = res["extracted"]
    assert extracted["merchant"] == "Acme Electronics"
    assert extracted["invoice_number"] == "INV-9021"
    assert extracted["purchase_amount"] == 1250.00
