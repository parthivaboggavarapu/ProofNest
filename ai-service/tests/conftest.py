"""Pytest shared fixtures and synthetic document generators."""

import io
import pytest
from starlette.testclient import TestClient
from PIL import Image, ImageDraw
import pypdf

from app.config import settings
from app.main import app
from app.services.openrouter_service import openrouter_service


@pytest.fixture(autouse=True)
def _clear_local_api_key(monkeypatch):
    """Ensure local .env AI_SERVICE_API_KEY does not interfere with test suites."""
    monkeypatch.setattr(settings, "AI_SERVICE_API_KEY", None)


@pytest.fixture
def client():
    """FastAPI TestClient fixture."""
    return TestClient(app)


@pytest.fixture
def sample_invoice_pdf():
    """Generates a synthetic PDF file with extractable text for testing."""
    pdf_text = (
        "%PDF-1.4\n"
        "1 0 obj\n"
        "<< /Type /Catalog /Pages 2 0 R >>\n"
        "endobj\n"
        "2 0 obj\n"
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>\n"
        "endobj\n"
        "3 0 obj\n"
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792]\n"
        "   /Resources << /Font << /F1 4 0 R >> >>\n"
        "   /Contents 5 0 R >>\n"
        "endobj\n"
        "4 0 obj\n"
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\n"
        "endobj\n"
        "5 0 obj\n"
        "<< /Length 300 >>\n"
        "stream\n"
        "BT\n"
        "/F1 12 Tf\n"
        "50 720 Td\n"
        "(TAX INVOICE) Tj\n"
        "0 -20 Td\n"
        "(Acme Electronics Store) Tj\n"
        "0 -20 Td\n"
        "(Invoice Number: INV-9021) Tj\n"
        "0 -20 Td\n"
        "(Bill To: Customer) Tj\n"
        "0 -20 Td\n"
        "(Product: UltraBook Pro 15) Tj\n"
        "0 -20 Td\n"
        "(Date: 2024-05-15) Tj\n"
        "0 -20 Td\n"
        "(Subtotal: $1250.00 USD) Tj\n"
        "0 -20 Td\n"
        "(Total Amount: $1250.00 USD) Tj\n"
        "0 -20 Td\n"
        "(Warranty Details: 24 Months Manufacturer Warranty) Tj\n"
        "ET\n"
        "endstream\n"
        "endobj\n"
        "xref\n"
        "0 6\n"
        "0000000000 65535 f \n"
        "0000000009 00000 n \n"
        "0000000058 00000 n \n"
        "0000000115 00000 n \n"
        "0000000244 00000 n \n"
        "0000000318 00000 n \n"
        "trailer\n"
        "<< /Size 6 /Root 1 0 R >>\n"
        "startxref\n"
        "690\n"
        "%%EOF\n"
    )
    return pdf_text.encode("latin1")


@pytest.fixture
def sample_receipt_image():
    """Generates a synthetic PNG image representing a retail receipt with text."""
    img = Image.new("RGB", (400, 300), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.text((20, 20), "RECEIPT", fill=(0, 0, 0))
    draw.text((20, 50), "Corner Mart", fill=(0, 0, 0))
    draw.text((20, 80), "Date: 2024-06-10", fill=(0, 0, 0))
    draw.text((20, 110), "Item: Wireless Mouse", fill=(0, 0, 0))
    draw.text((20, 140), "Amount: $29.99 USD", fill=(0, 0, 0))
    draw.text((20, 170), "Cashier: John", fill=(0, 0, 0))

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def sample_warranty_card_image():
    """Generates a synthetic PNG image for a warranty card."""
    img = Image.new("RGB", (400, 250), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.text((20, 20), "OFFICIAL WARRANTY CARD", fill=(0, 0, 0))
    draw.text((20, 50), "Brand: Sony Audio", fill=(0, 0, 0))
    draw.text((20, 80), "Product: WH-1000XM5 Headphones", fill=(0, 0, 0))
    draw.text((20, 110), "Warranty Duration: 1 Year", fill=(0, 0, 0))
    draw.text((20, 140), "Purchase Date: 2024-01-15", fill=(0, 0, 0))
    draw.text((20, 170), "Expiry Date: 2025-01-15", fill=(0, 0, 0))

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def sample_corrupted_file():
    """Returns random corrupted bytes with a .pdf extension."""
    return b"%PDF-corrupted_invalid_binary_data_garbage\x00\x01\x02\x03"


@pytest.fixture
def mock_openrouter_invoice(monkeypatch):
    """Mocks OpenRouter completion for offline invoice tests."""
    mock_data = {
        "merchant": "Acme Electronics",
        "brand": "Acme",
        "product_name": "UltraBook Pro 15",
        "product_category": "Electronics",
        "purchase_date": "2024-05-15",
        "invoice_number": "INV-9021",
        "purchase_amount": 1250.00,
        "currency": "USD",
        "warranty_details": "24 Months Manufacturer Warranty"
    }

    def fake_generate(*args, **kwargs):
        import json
        return {
            "success": True,
            "content": f"```json\n{json.dumps(mock_data)}\n```",
            "error": None
        }

    monkeypatch.setattr(openrouter_service, "generate_chat_completion", fake_generate)
    return mock_data
