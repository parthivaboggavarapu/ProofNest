"""PDF text extraction service with safety, encryption checks, and scanned document detection."""

import io
from typing import Dict, Any, List
import pypdf
from pypdf.errors import PdfReadError
from app.config import settings


class PdfService:
    """Handles text extraction and analysis from PDF byte streams."""

    @staticmethod
    def extract_text_from_pdf(pdf_bytes: bytes) -> Dict[str, Any]:
        """
        Extracts textual content from PDF bytes.
        Handles multi-page, empty, password-protected, and corrupted documents.
        """
        warnings: List[str] = []
        errors: List[str] = []
        extracted_pages: List[str] = []
        total_pages = 0
        is_scanned = False

        if not pdf_bytes:
            return {
                "text": "",
                "page_count": 0,
                "is_scanned": False,
                "is_encrypted": False,
                "warnings": warnings,
                "errors": ["PDF stream is empty (0 bytes)."]
            }

        try:
            stream = io.BytesIO(pdf_bytes)
            reader = pypdf.PdfReader(stream)

            # Check password protection
            if reader.is_encrypted:
                return {
                    "text": "",
                    "page_count": 0,
                    "is_scanned": False,
                    "is_encrypted": True,
                    "warnings": warnings,
                    "errors": ["PDF is password-protected and cannot be read without credentials."]
                }

            total_pages = len(reader.pages)
            if total_pages == 0:
                return {
                    "text": "",
                    "page_count": 0,
                    "is_scanned": False,
                    "is_encrypted": False,
                    "warnings": warnings,
                    "errors": ["PDF contains 0 pages."]
                }

            # Enforce page limits
            pages_to_process = min(total_pages, settings.MAX_PDF_PAGES)
            if total_pages > settings.MAX_PDF_PAGES:
                warnings.append(
                    f"PDF contains {total_pages} pages, which exceeds the max limit of {settings.MAX_PDF_PAGES}. "
                    f"Only the first {settings.MAX_PDF_PAGES} pages were processed."
                )

            total_char_count = 0
            for idx in range(pages_to_process):
                try:
                    page = reader.pages[idx]
                    page_text = page.extract_text() or ""
                    cleaned = page_text.strip()
                    total_char_count += len(cleaned)
                    if cleaned:
                        extracted_pages.append(cleaned)
                except Exception as page_err:
                    warnings.append(f"Failed to extract text from page {idx + 1}: {str(page_err)}")

            combined_text = "\n\n--- PAGE BREAK ---\n\n".join(extracted_pages)

            # Detect whether this is a scanned PDF (minimal or zero native text)
            if total_char_count < 40 and total_pages > 0:
                is_scanned = True
                warnings.append("PDF appears to be a scanned document or image-only PDF with minimal selectable text.")

            return {
                "text": combined_text,
                "page_count": total_pages,
                "processed_pages": pages_to_process,
                "is_scanned": is_scanned,
                "is_encrypted": False,
                "warnings": warnings,
                "errors": errors
            }

        except PdfReadError as e:
            return {
                "text": "",
                "page_count": 0,
                "is_scanned": False,
                "is_encrypted": False,
                "warnings": warnings,
                "errors": [f"Corrupted or invalid PDF format: {str(e)}"]
            }
        except Exception as e:
            return {
                "text": "",
                "page_count": 0,
                "is_scanned": False,
                "is_encrypted": False,
                "warnings": warnings,
                "errors": [f"Unexpected error while reading PDF: {str(e)}"]
            }
