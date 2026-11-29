"""Application configuration loaded from environment variables."""

import os
from pathlib import Path
from typing import List, Optional, Union
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field, field_validator


_BASE_DIR = Path(__file__).resolve().parent.parent
_ENV_FILES = (
    str(_BASE_DIR / ".env"),
    str(_BASE_DIR.parent / "backend" / ".env"),
    "../backend/.env",
    ".env"
)


class Settings(BaseSettings):
    """Central configuration for ProofNest AI Service."""

    # Server configuration
    HOST: str = "127.0.0.1"
    PORT: int = 8000
    ENVIRONMENT: str = "development"
    LOG_LEVEL: str = "INFO"

    # Service-to-Service Security
    AI_SERVICE_API_KEY: Optional[str] = None

    # OpenRouter API Configuration
    OPENROUTER_API_KEY: Optional[str] = None
    OPENROUTER_MODEL: str = "nvidia/nemotron-3.5-super-vl:free"
    OPENROUTER_BASE_URL: str = "https://openrouter.ai/api/v1"
    OPENROUTER_TIMEOUT_SECONDS: float = 30.0
    OPENROUTER_MAX_RETRIES: int = 3

    # OCR Configuration
    OCR_ENGINE: str = "tesseract"
    TESSERACT_PATH: Optional[str] = None

    # Embedding Configuration
    EMBEDDING_PROVIDER: str = "local"  # 'local' or 'openrouter'
    EMBEDDING_API_KEY: Optional[str] = None
    EMBEDDING_MODEL: str = "sentence-transformers/all-MiniLM-L6-v2"

    # Security & Upload Limits
    MAX_UPLOAD_SIZE_BYTES: int = 10 * 1024 * 1024  # 10 MB default
    MAX_PDF_PAGES: int = 15
    ALLOWED_MIME_TYPES: Union[List[str], str] = [
        "application/pdf",
        "image/jpeg",
        "image/png",
        "image/webp"
    ]
    CORS_ORIGINS: Union[List[str], str] = [
        "http://localhost:4000",
        "http://localhost:5173",
        "http://127.0.0.1:4000",
        "http://127.0.0.1:5173"
    ]

    model_config = SettingsConfigDict(
        env_file=_ENV_FILES,
        env_file_encoding="utf-8",
        extra="ignore"
    )

    @field_validator("ALLOWED_MIME_TYPES", mode="before")
    @classmethod
    def parse_mime_types(cls, v):
        if isinstance(v, str):
            return [mime.strip() for mime in v.split(",") if mime.strip()]
        return v

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, v):
        if isinstance(v, str):
            return [origin.strip() for origin in v.split(",") if origin.strip()]
        return v

    def resolve_tesseract_path(self) -> Optional[str]:
        """Automatically resolve tesseract executable if not provided."""
        if self.TESSERACT_PATH and Path(self.TESSERACT_PATH).exists():
            return self.TESSERACT_PATH

        standard_paths = [
            r"C:\Program Files\Tesseract-OCR\tesseract.exe",
            r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
            "/usr/bin/tesseract",
            "/usr/local/bin/tesseract",
        ]
        for p in standard_paths:
            if Path(p).exists():
                return p
        return None

    def is_production(self) -> bool:
        return self.ENVIRONMENT.lower() in ("production", "prod")


settings = Settings()
