"""Optical Character Recognition (OCR) service utilizing Tesseract and Pillow."""

import io
import re
from pathlib import Path
from typing import Dict, Any, List, Optional
from PIL import Image, ImageOps, ImageEnhance, ImageFilter
import pytesseract
from app.config import settings


class OcrService:
    """Provides image OCR processing, contrast normalization, multi-layout parsing, and Tesseract invocation."""

    def __init__(self):
        self._init_tesseract()

    def _init_tesseract(self):
        tess_path = settings.resolve_tesseract_path()
        if tess_path:
            pytesseract.pytesseract.tesseract_cmd = tess_path
            self.tesseract_available = True
            self.tesseract_path = tess_path
        else:
            self.tesseract_available = False
            self.tesseract_path = None

    def is_available(self) -> bool:
        return self.tesseract_available

    def preprocess_image(
        self,
        image: Image.Image,
        upscale: bool = False,
        contrast: float = 1.8,
        sharpen: bool = False
    ) -> Image.Image:
        """
        Preprocesses an image for optimal OCR:
        - Corrects EXIF rotation.
        - Optionally upscales low-res images via LANCZOS.
        - Converts to grayscale.
        - Enhances contrast.
        - Optionally applies unsharp mask / sharpening.
        """
        # Apply EXIF rotation if available
        image = ImageOps.exif_transpose(image)

        # Upscale if requested and image is relatively small
        if upscale and (image.width < 1500 or image.height < 1500):
            scale = 1.5
            new_size = (int(image.width * scale), int(image.height * scale))
            image = image.resize(new_size, Image.Resampling.LANCZOS)

        # Convert to grayscale
        if image.mode != "L":
            image = image.convert("L")

        # Increase contrast for binarization
        if contrast != 1.0:
            enhancer = ImageEnhance.Contrast(image)
            image = enhancer.enhance(contrast)

        # Sharpening
        if sharpen:
            image = image.filter(ImageFilter.SHARPEN)

        return image

    def _detect_tabular_lines(self, text: str) -> List[Dict[str, Any]]:
        """Identifies lines with columnar / tabular patterns (e.g. quantity, description, unit price, total)."""
        tables = []
        for line in text.splitlines():
            line_str = line.strip()
            if not line_str:
                continue
            # Look for lines with vertical bars, tabs, or multiple numeric columns
            if "|" in line_str:
                cols = [c.strip() for c in line_str.split("|") if c.strip()]
                if len(cols) >= 2:
                    tables.append({"raw": line_str, "columns": cols})
            else:
                # Check for line with description followed by price / numbers
                parts = re.split(r"\s{2,}", line_str)
                if len(parts) >= 2 and any(re.search(r"\d", p) for p in parts[1:]):
                    tables.append({"raw": line_str, "columns": parts})
        return tables

    def extract_text_from_image(
        self,
        image_bytes: bytes,
        multi_pass: bool = True
    ) -> Dict[str, Any]:
        """
        Performs multi-pass OCR on image bytes.
        Returns:
            text: full cleaned OCR text
            layout_text: tabular/uniform block layout text
            confidence: average confidence (0.0 - 1.0)
            tables: detected tabular rows
            image_size: dimensions string
            warnings: list of warnings
            errors: list of errors
        """
        warnings: List[str] = []
        errors: List[str] = []

        if not self.tesseract_available:
            return {
                "text": "",
                "layout_text": "",
                "confidence": None,
                "tables": [],
                "warnings": warnings,
                "errors": [
                    "Tesseract OCR is not available on the server. Please install Tesseract or configure TESSERACT_PATH."
                ]
            }

        if not image_bytes:
            return {
                "text": "",
                "layout_text": "",
                "confidence": None,
                "tables": [],
                "warnings": warnings,
                "errors": ["Image byte stream is empty (0 bytes)."]
            }

        try:
            stream = io.BytesIO(image_bytes)
            img = Image.open(stream)

            width, height = img.size
            if width == 0 or height == 0:
                return {
                    "text": "",
                    "layout_text": "",
                    "confidence": None,
                    "tables": [],
                    "warnings": warnings,
                    "errors": ["Image has invalid dimensions (0x0)."]
                }

            if width < 100 or height < 100:
                warnings.append(f"Image resolution is very low ({width}x{height}px); OCR accuracy may be degraded.")

            # Pass 1: Standard layout analysis (PSM 3)
            processed_img1 = self.preprocess_image(img, upscale=False, contrast=1.8)
            text_psm3 = pytesseract.image_to_string(processed_img1, config="--psm 3").strip()

            # Pass 2: Single uniform block of text (PSM 6) for preserving horizontal column alignments
            text_psm6 = ""
            if multi_pass:
                try:
                    text_psm6 = pytesseract.image_to_string(processed_img1, config="--psm 6").strip()
                except Exception:
                    text_psm6 = ""

            # Primary text is PSM 3; if PSM 3 is empty but PSM 6 found text, use PSM 6
            primary_text = text_psm3 if text_psm3 else text_psm6

            # Compute confidence from image_to_data
            confidence: Optional[float] = None
            try:
                data = pytesseract.image_to_data(processed_img1, output_type=pytesseract.Output.DICT)
                conf_list = [int(c) for c in data.get("conf", []) if str(c).lstrip("-").isdigit() and int(c) >= 0]
                if conf_list:
                    confidence = round(sum(conf_list) / (len(conf_list) * 100.0), 2)
            except Exception:
                confidence = None

            # Detect tabular structures
            tables = self._detect_tabular_lines(text_psm6 if text_psm6 else primary_text)

            if not primary_text:
                warnings.append("OCR completed successfully, but no readable text was detected in the image.")

            return {
                "text": primary_text,
                "layout_text": text_psm6,
                "confidence": confidence,
                "tables": tables,
                "image_size": f"{width}x{height}",
                "warnings": warnings,
                "errors": errors
            }

        except Exception as e:
            return {
                "text": "",
                "layout_text": "",
                "confidence": None,
                "tables": [],
                "warnings": warnings,
                "errors": [f"OCR execution failed: {str(e)}"]
            }


ocr_service = OcrService()
