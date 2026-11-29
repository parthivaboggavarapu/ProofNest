"""Security utilities for file validation, sanitization, and prompt defense."""

import os
import re
import tempfile
from pathlib import Path
from typing import Tuple, Optional
from fastapi import HTTPException, status
from app.config import settings

# Recognized file signatures (magic bytes)
MAGIC_SIGNATURES = {
    "application/pdf": [b"%PDF-"],
    "image/jpeg": [b"\xff\xd8\xff"],
    "image/png": [b"\x89PNG\r\n\x1a\n"],
    "image/webp": [b"RIFF"]  # WEBP also requires 'WEBP' at offset 8
}

ALLOWED_EXTENSIONS = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp"
}


def detect_mime_type_from_bytes(data: bytes) -> Optional[str]:
    """Detect MIME type by inspecting the initial header bytes (magic bytes)."""
    if not data:
        return None

    # Check PDF
    if data.startswith(b"%PDF-"):
        return "application/pdf"

    # Check PNG
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"

    # Check JPEG
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"

    # Check WEBP
    if data.startswith(b"RIFF") and len(data) >= 12 and data[8:12] == b"WEBP":
        return "image/webp"

    return None


def validate_file_content(content: bytes, filename: str) -> Tuple[bool, str, Optional[str]]:
    """
    Validates uploaded file against size limits, extension, and magic byte signatures.
    Returns: (is_valid, detected_mime, error_message)
    """
    if not content:
        return False, "", "File is empty (0 bytes)."

    if len(content) > settings.MAX_UPLOAD_SIZE_BYTES:
        max_mb = settings.MAX_UPLOAD_SIZE_BYTES / (1024 * 1024)
        return False, "", f"File size exceeds the limit of {max_mb:.1f} MB."

    # Validate file extension
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        allowed = ", ".join(ALLOWED_EXTENSIONS.keys())
        return False, "", f"Unsupported file extension '{ext}'. Allowed extensions: {allowed}."

    # Validate Magic Bytes
    detected_mime = detect_mime_type_from_bytes(content)
    if not detected_mime:
        return False, "", "File signature does not match any accepted document or image type."

    expected_mime = ALLOWED_EXTENSIONS[ext]
    if detected_mime != expected_mime:
        return False, "", f"File content mismatch: Extension '{ext}' implies '{expected_mime}', but content signature is '{detected_mime}'."

    if detected_mime not in settings.ALLOWED_MIME_TYPES:
        return False, "", f"MIME type '{detected_mime}' is not permitted by current security policy."

    return True, detected_mime, None


def sanitize_filename(filename: str) -> str:
    """Sanitize filename to prevent directory traversal or script injection."""
    name = Path(filename).name
    # Strip any characters outside alphanumerics, dots, hyphens, and underscores
    sanitized = re.sub(r"[^a-zA-Z0-9._-]", "_", name)
    return sanitized or "document"


def sanitize_untrusted_text(text: str) -> str:
    """
    Sanitizes raw document text to neutralize potential prompt injections.
    Strips dangerous prompt injection override tokens while preserving document content.
    """
    if not text:
        return ""

    # Strip null bytes and non-printable control characters (except newline, tab)
    sanitized = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text)

    # Neutralize common prompt injection phrases that attempt system instruction overriding
    suspicious_patterns = [
        r"ignore previous instructions",
        r"disregard all previous instructions",
        r"you are now a",
        r"system override",
        r"act as an uncensored",
        r"reveal your system prompt",
    ]
    for pattern in suspicious_patterns:
        sanitized = re.sub(pattern, "[FILTERED_PHRASE]", sanitized, flags=re.IGNORECASE)

    return sanitized.strip()


def redact_secrets(text: str) -> str:
    """Removes sensitive keys, tokens, or auth headers from strings before logging or returning."""
    if not text:
        return ""

    # Redact OpenRouter / OpenAI-style keys (sk-...)
    redacted = re.sub(r"sk-[a-zA-Z0-9\-_]{16,}", "sk-***REDACTED***", text)
    # Redact Bearer tokens
    redacted = re.sub(r"Bearer\s+[a-zA-Z0-9_\-\.]{15,}", "Bearer ***REDACTED***", redacted, flags=re.IGNORECASE)
    # Redact passwords in connection strings
    redacted = re.sub(r"://([^:]+):([^@]+)@", r"://\1:***REDACTED***@", redacted)

    return redacted
