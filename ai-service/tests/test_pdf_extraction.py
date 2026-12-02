"""Tests for PDF text extraction, encryption, corrupted data, and limits."""

import io
import pytest
import pypdf
from app.services.pdf_service import PdfService


def test_text_pdf_extraction(sample_invoice_pdf):
    res = PdfService.extract_text_from_pdf(sample_invoice_pdf)
    assert len(res["errors"]) == 0
    assert res["page_count"] == 1
    assert "INVOICE" in res["text"]
    assert "UltraBook Pro 15" in res["text"]
    assert "Total Amount: $1250.00 USD" in res["text"]


def test_multi_page_pdf():
    writer = pypdf.PdfWriter()
    for i in range(3):
        writer.add_blank_page(width=200, height=200)
    buf = io.BytesIO()
    writer.write(buf)

    res = PdfService.extract_text_from_pdf(buf.getvalue())
    assert res["page_count"] == 3
    assert res["is_scanned"] is True  # Blank pages have 0 text


def test_empty_pdf_stream():
    res = PdfService.extract_text_from_pdf(b"")
    assert len(res["errors"]) > 0
    assert "empty" in res["errors"][0]


def test_corrupted_pdf_handling(sample_corrupted_file):
    res = PdfService.extract_text_from_pdf(sample_corrupted_file)
    assert len(res["errors"]) > 0
    assert "Corrupted or invalid" in res["errors"][0] or "Unexpected error" in res["errors"][0]


def test_password_protected_pdf():
    writer = pypdf.PdfWriter()
    writer.add_blank_page(width=200, height=200)
    writer.encrypt("secret_password")
    buf = io.BytesIO()
    writer.write(buf)

    res = PdfService.extract_text_from_pdf(buf.getvalue())
    assert res["is_encrypted"] is True
    assert len(res["errors"]) > 0
    assert "password-protected" in res["errors"][0].lower()


def test_empty_scanned_pdf_requires_review():
    from app.services.extraction_service import extraction_service

    writer = pypdf.PdfWriter()
    writer.add_blank_page(width=200, height=200)
    buf = io.BytesIO()
    writer.write(buf)

    res = extraction_service.process_file_pipeline(buf.getvalue(), "blank_scan.pdf")
    assert res["success"] is True
    assert res["requires_review"] is True
    assert res["confidence"] == 0.0
    assert res["full_text"] == ""
    assert any("No readable text" in w or "empty" in w.lower() for w in res["warnings"])
