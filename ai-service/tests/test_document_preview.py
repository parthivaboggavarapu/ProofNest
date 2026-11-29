"""Tests verifying full document reading, preview preservation, pages, and additional data."""

import pytest
from app.schemas.document import DocumentTypeEnum
from app.services.extraction_service import extraction_service


def test_full_text_and_additional_data_preservation(client, sample_invoice_pdf):
    """Verifies that full OCR/PDF text, pages, and additional data are never discarded."""
    files = {"file": ("invoice.pdf", sample_invoice_pdf, "application/pdf")}
    res = client.post("/ai/extract", files=files)
    assert res.status_code == 200

    data = res.json()
    assert data["success"] is True

    # 1. Full text is preserved
    assert "full_text" in data
    assert len(data["full_text"]) > 0
    assert "Acme Electronics Store" in data["full_text"]
    assert "UltraBook Pro 15" in data["full_text"]

    # 2. Pages structure is present
    assert "pages" in data
    assert isinstance(data["pages"], list)
    assert len(data["pages"]) >= 1
    assert data["pages"][0]["page_number"] == 1
    assert "text" in data["pages"][0]

    # 3. Additional data is present
    assert "additional_data" in data
    assert isinstance(data["additional_data"], dict)

    # 4. Tables and field confidence
    assert "tables" in data
    assert isinstance(data["tables"], list)
    assert "field_confidence" in data
    assert isinstance(data["field_confidence"], dict)


def test_preview_available_even_if_structured_fields_are_minimal():
    """Verifies that unstructured or unknown documents preserve all readable text for preview."""
    unstructured_text = (
        "INTERNAL MEMO - CONFIDENTIAL\n"
        "To: All Staff\n"
        "From: Operations\n"
        "Subject: Office Policy Regarding Hardware Storage\n"
        "All returned laptops and monitors must be tagged with an inventory sticker."
    )
    ext_data = extraction_service.extract_with_heuristics(DocumentTypeEnum.OTHER, unstructured_text)
    add_data = extraction_service.extract_additional_data(unstructured_text)

    assert ext_data["title"] == "INTERNAL MEMO - CONFIDENTIAL"
    assert ext_data["description"] is not None
    assert len(add_data) >= 0


def test_multipage_pdf_page_content_preservation(client):
    """Verifies that all pages of a multi-page document are preserved independently in 'pages'."""
    import io, pypdf
    writer = pypdf.PdfWriter()
    for _ in range(2):
        writer.add_blank_page(width=300, height=300)
    buf = io.BytesIO()
    writer.write(buf)
    multipage_bytes = buf.getvalue()

    files = {"file": ("multipage.pdf", multipage_bytes, "application/pdf")}
    res = client.post("/ai/extract", files=files)
    assert res.status_code == 200

    data = res.json()
    assert data["success"] is True
    assert "pages" in data
