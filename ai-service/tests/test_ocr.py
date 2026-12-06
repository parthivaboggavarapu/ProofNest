"""Tests for OCR service, image preprocessing, and Tesseract recognition."""

import io
import pytest
from PIL import Image, ImageDraw
from app.services.ocr_service import ocr_service


def test_tesseract_availability():
    # Verify Tesseract is detected and executable
    assert ocr_service.is_available() is True
    assert ocr_service.tesseract_path is not None


def test_image_ocr_text_extraction(sample_receipt_image):
    res = ocr_service.extract_text_from_image(sample_receipt_image)
    assert len(res["errors"]) == 0
    assert "RECEIPT" in res["text"].upper()
    assert "CORNER MART" in res["text"].upper() or "MART" in res["text"].upper()


def test_low_resolution_image_warning():
    # Create tiny image (50x50 px)
    img = Image.new("RGB", (50, 50), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.text((5, 5), "Hi", fill=(0, 0, 0))
    buf = io.BytesIO()
    img.save(buf, format="PNG")

    res = ocr_service.extract_text_from_image(buf.getvalue())
    assert any("resolution is very low" in w for w in res["warnings"])


def test_empty_image_stream():
    res = ocr_service.extract_text_from_image(b"")
    assert len(res["errors"]) > 0
    assert "empty" in res["errors"][0]


def test_oversized_image_downscaled_and_timed():
    # Create oversized 3600x2400 image and verify bounded downscale + stage timings
    img = Image.new("RGB", (3600, 2400), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.text((100, 100), "RECEIPT TOTAL $50.00", fill=(0, 0, 0))

    from app.services.ocr_service import MAX_OCR_DIMENSION
    processed = ocr_service.preprocess_image(img)
    assert max(processed.width, processed.height) <= MAX_OCR_DIMENSION

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    res = ocr_service.extract_text_from_image(buf.getvalue())
    assert len(res["errors"]) == 0
    assert "timings" in res
    assert res["timings"]["preprocess_ms"] >= 0
    assert res["timings"]["tesseract_ms"] >= 0
    assert res["timings"]["total_ms"] >= 0
