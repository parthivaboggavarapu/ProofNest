"""Tests for document classification across 8 categories with confidence estimation."""

import pytest
from app.services.classifier_service import classifier_service
from app.schemas.document import DocumentTypeEnum


def test_classify_invoice():
    text = "TAX INVOICE #9821\nAcme Corp\nBill To: John Doe\nTotal: $120.00\nSubtotal: $100.00\nVAT: $20.00"
    res = classifier_service.classify(text)
    assert res["document_type"] == DocumentTypeEnum.INVOICE
    assert res["confidence"] >= 0.70
    assert res["requires_review"] is False


def test_classify_receipt():
    text = "RECEPTION / CASHIER REGISTER\nCorner Grocery Store\nSales Receipt #441\nCard Tender: $14.50\nChange Due: $0.00"
    res = classifier_service.classify(text)
    assert res["document_type"] == DocumentTypeEnum.RECEIPT
    assert res["confidence"] >= 0.70


def test_classify_warranty_card():
    text = "OFFICIAL WARRANTY CARD\nSony Electronics Limited Warranty\nCoverage Period: 24 Months\nTerms and Conditions Apply"
    res = classifier_service.classify(text)
    assert res["document_type"] == DocumentTypeEnum.WARRANTY_CARD


def test_classify_insurance():
    text = "CERTIFICATE OF INSURANCE\nPolicy Number: POL-554421\nPolicyholder: Jane Smith\nCoverage Details: Comprehensive Auto"
    res = classifier_service.classify(text)
    assert res["document_type"] == DocumentTypeEnum.INSURANCE


def test_classify_bill():
    text = "ELECTRICITY UTILITY BILL\nPower & Light Co.\nBilling Cycle: May 2024\nBill Date: 2024-05-01\nDue Date: 2024-05-20\nAmount Due: $85.40"
    res = classifier_service.classify(text)
    assert res["document_type"] == DocumentTypeEnum.BILL


def test_classify_certificate():
    text = "CERTIFICATE OF ACHIEVEMENT\nThis is to certify that John Doe has completed Advanced Python Certification\nAccredited by Board"
    res = classifier_service.classify(text)
    assert res["document_type"] == DocumentTypeEnum.CERTIFICATE


def test_classify_unknown_empty():
    res = classifier_service.classify("")
    assert res["document_type"] == DocumentTypeEnum.UNKNOWN
    assert res["requires_review"] is True


def test_classify_conflicting_signals():
    # Content mentioning both receipt and utility bill
    text = "Receipt for Payment of Electricity Bill with cashier and utility bill details."
    doc_type, conf, req_review, reason = classifier_service.classify_heuristics(text)
    assert req_review is True
    assert "Conflicting" in reason or conf < 0.75


def test_classify_repair_document_and_workflow_mapping():
    text = (
        "Authorized Service Centre Repair Invoice\n"
        "Job Card No: JC-2026-441\n"
        "Reported Problem: Compressor noise\n"
        "Diagnosis: Fan motor bearing worn\n"
        "Parts Replaced: Condenser fan motor\n"
        "Labour Charges: INR 800\n"
        "Total Repair Cost: INR 2450\n"
    )
    res = classifier_service.classify(text)
    assert res["document_type"] == DocumentTypeEnum.REPAIR
    assert res["workflow_category"] == "REPAIR_DOCUMENT"
    assert res["confidence"] >= 0.7


def test_classify_extended_warranty_certificate_workflow():
    text = (
        "Extended Warranty Certificate\n"
        "Manufacturer Warranty & Protection Plan\n"
        "Warranty Registration No: WR-88912\n"
        "Coverage Period: 24 Months\n"
    )
    res = classifier_service.classify(text)
    assert res["document_type"] == DocumentTypeEnum.WARRANTY_CARD
    assert res["workflow_category"] == "WARRANTY_DOCUMENT"
