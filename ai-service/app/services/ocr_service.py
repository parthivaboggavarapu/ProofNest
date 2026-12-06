"""Optical Character Recognition (OCR) service utilizing Tesseract and Pillow."""

import io
import logging
import re
import time
from typing import Dict, Any, List, Optional, Tuple
from PIL import Image, ImageOps, ImageEnhance, ImageFilter
import pytesseract
from app.config import settings

logger = logging.getLogger("proofnest-ocr-service")

MAX_OCR_DIMENSION = 2400
MIN_UPSCALE_DIMENSION = 1400


class OcrService:
    """Provides image OCR processing, bounded resizing, single-pass parsing, and Tesseract invocation."""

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
        upscale: bool = True,
        contrast: float = 1.0,
        sharpen: bool = False,
        max_dimension: int = MAX_OCR_DIMENSION,
    ) -> Image.Image:
        """
        Preprocesses an image for fast, accurate OCR on CPU-constrained hosts:
        - Corrects EXIF rotation.
        - Downscales oversized photos (> max_dimension px) to bound Tesseract runtime.
        - Upscales low/medium-resolution photos (< 1400px) so small table text reaches ~30px cap height.
        - Converts to grayscale, normalizes contrast with autocontrast, and applies gentle unsharp masking.
        """
        image = ImageOps.exif_transpose(image)

        if max_dimension and (image.width > max_dimension or image.height > max_dimension):
            image = image.copy()
            image.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)
        elif upscale and image.width >= 100 and image.height >= 100 and (
            image.width < MIN_UPSCALE_DIMENSION or image.height < MIN_UPSCALE_DIMENSION
        ):
            max_side = max(image.width, image.height)
            scale = min(2.0, max_dimension / max_side) if max_dimension else 2.0
            if scale > 1.05:
                new_size = (int(image.width * scale), int(image.height * scale))
                image = image.resize(new_size, Image.Resampling.LANCZOS)

        if image.mode != "L":
            image = image.convert("L")

        image = ImageOps.autocontrast(image, cutoff=1)

        if contrast != 1.0:
            enhancer = ImageEnhance.Contrast(image)
            image = enhancer.enhance(contrast)

        if sharpen:
            image = image.filter(ImageFilter.UnsharpMask(radius=1.0, percent=100, threshold=3))

        return image

    @staticmethod
    def _reconstruct_text_and_confidence(data: Dict[str, List[Any]]) -> Tuple[str, Optional[float]]:
        """
        Reconstructs reading-order lines and average word confidence from a single image_to_data call.
        Groups words by visual Y-coordinate bands when bounding boxes are available so multi-column
        invoice key-value pairs (e.g. 'Date : 25/04/2018') stay on the same line.
        """
        texts = data.get("text") or []
        confs = data.get("conf") or []
        blocks = data.get("block_num") or []
        pars = data.get("par_num") or []
        lines = data.get("line_num") or []
        tops = data.get("top") or []
        lefts = data.get("left") or []
        heights = data.get("height") or []

        conf_values: List[int] = []
        positioned_words: List[Tuple[int, int, int, str]] = []
        line_buckets: Dict[Tuple[int, int, int], List[str]] = {}
        has_boxes = len(tops) == len(texts) and len(lefts) == len(texts) and len(texts) > 0

        for idx, word in enumerate(texts):
            word_str = str(word or "").strip()
            if idx < len(confs):
                raw_conf = str(confs[idx]).strip()
                if raw_conf.lstrip("-").isdigit():
                    c_val = int(raw_conf)
                    if c_val >= 0:
                        conf_values.append(c_val)

            if not word_str:
                continue

            if has_boxes:
                top_val = int(tops[idx])
                left_val = int(lefts[idx])
                h_val = int(heights[idx]) if idx < len(heights) else 20
                positioned_words.append((top_val, left_val, max(h_val, 10), word_str))
            else:
                key = (
                    int(blocks[idx]) if idx < len(blocks) else 0,
                    int(pars[idx]) if idx < len(pars) else 0,
                    int(lines[idx]) if idx < len(lines) else 0,
                )
                line_buckets.setdefault(key, []).append(word_str)

        if has_boxes and positioned_words:
            positioned_words.sort(key=lambda item: (item[0], item[1]))
            visual_rows: List[List[Tuple[int, int, int, str]]] = []
            for item in positioned_words:
                top_val, _, h_val, _ = item
                placed = False
                if visual_rows:
                    ref_top = visual_rows[-1][0][0]
                    ref_h = visual_rows[-1][0][2]
                    tol = max(12, int(max(h_val, ref_h) * 0.6))
                    if abs(top_val - ref_top) <= tol:
                        visual_rows[-1].append(item)
                        placed = True
                if not placed:
                    visual_rows.append([item])

            reconstructed_lines = [
                " ".join(w[3] for w in sorted(row, key=lambda x: x[1]))
                for row in visual_rows
                if row
            ]
        else:
            reconstructed_lines = [" ".join(words) for words in line_buckets.values() if words]

        full_text = "\n".join(reconstructed_lines).strip()
        confidence = (
            round(sum(conf_values) / (len(conf_values) * 100.0), 2)
            if conf_values
            else None
        )
        return full_text, confidence

    def _detect_tabular_lines(self, text: str) -> List[Dict[str, Any]]:
        """Identifies lines with columnar / tabular patterns (e.g. description, price, total)."""
        tables = []
        for line in text.splitlines():
            line_str = line.strip()
            if not line_str:
                continue
            if "|" in line_str:
                cols = [c.strip() for c in line_str.split("|") if c.strip()]
                if len(cols) >= 2:
                    tables.append({"raw": line_str, "columns": cols})
            else:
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
        Performs bounded, single-pass-first OCR on image bytes (with fallback pass only when needed).
        Returns text, layout_text, confidence, tables, image_size, timings, warnings, errors.
        """
        total_start = time.perf_counter()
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
            with Image.open(stream) as img:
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
                    warnings.append(
                        f"Image resolution is very low ({width}x{height}px); OCR accuracy may be degraded."
                    )

                prep_start = time.perf_counter()
                processed_img = self.preprocess_image(img, upscale=True, contrast=1.0, sharpen=False)
                preprocess_ms = round((time.perf_counter() - prep_start) * 1000, 1)

            tess_start = time.perf_counter()
            data_psm3 = pytesseract.image_to_data(
                processed_img,
                config="--psm 3",
                output_type=pytesseract.Output.DICT,
            )
            primary_text, confidence = self._reconstruct_text_and_confidence(data_psm3)

            text_psm6 = ""
            primary_chars = len(re.sub(r"\s+", "", primary_text))
            if multi_pass and (
                primary_chars < 120
                or (confidence is not None and confidence < 0.72 and primary_chars < 400)
            ):
                try:
                    data_psm6 = pytesseract.image_to_data(
                        processed_img,
                        config="--psm 6",
                        output_type=pytesseract.Output.DICT,
                    )
                    text_psm6, conf_psm6 = self._reconstruct_text_and_confidence(data_psm6)
                    if not primary_text and text_psm6:
                        primary_text = text_psm6
                        confidence = conf_psm6
                except Exception:
                    text_psm6 = ""

            tesseract_ms = round((time.perf_counter() - tess_start) * 1000, 1)
            tables = self._detect_tabular_lines(text_psm6 if text_psm6 else primary_text)

            if not primary_text:
                warnings.append(
                    "OCR completed successfully, but no readable text was detected in the image."
                )

            total_ms = round((time.perf_counter() - total_start) * 1000, 1)
            timings = {
                "preprocess_ms": preprocess_ms,
                "tesseract_ms": tesseract_ms,
                "total_ms": total_ms,
            }
            logger.info(
                "OCR completed (%dx%d -> %dx%d) preprocess=%.1fms tesseract=%.1fms total=%.1fms",
                width,
                height,
                processed_img.width,
                processed_img.height,
                preprocess_ms,
                tesseract_ms,
                total_ms,
            )

            return {
                "text": primary_text,
                "layout_text": text_psm6,
                "confidence": confidence,
                "tables": tables,
                "image_size": f"{width}x{height}",
                "timings": timings,
                "warnings": warnings,
                "errors": errors,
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
