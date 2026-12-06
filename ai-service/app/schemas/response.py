"""Standardized response models for ProofNest AI Service."""

from typing import Optional, List, Dict, Any, Union
from pydantic import BaseModel, Field
from app.schemas.document import DocumentTypeEnum


class BaseAiResponse(BaseModel):
    """Universal deterministic envelope for all AI processing responses."""
    success: bool
    document_type: DocumentTypeEnum
    workflow_category: Optional[str] = Field(
        None,
        description="High-level workflow category: PURCHASE_INVOICE, WARRANTY_DOCUMENT, REPAIR_DOCUMENT, or OTHER"
    )
    confidence: Optional[float] = Field(None, ge=0.0, le=1.0)
    ocr_confidence: Optional[float] = Field(
        None, ge=0.0, le=1.0,
        description="Raw OCR text-recognition confidence"
    )
    extraction_confidence: Optional[float] = Field(
        None, ge=0.0, le=1.0,
        description="Structured field-extraction completeness/confidence"
    )
    inferred_fields: List[str] = Field(
        default_factory=list,
        description="Fields inferred from product/document context rather than explicitly labeled"
    )
    uncertain_fields: List[str] = Field(
        default_factory=list,
        description="Fields with low OCR confidence or ambiguous characters requiring review"
    )
    requires_review: bool = False
    extracted_data: Dict[str, Any] = Field(
        default_factory=dict,
        description="Predefined structured fields required by ProofNest"
    )
    additional_data: Dict[str, Any] = Field(
        default_factory=dict,
        description="Additional readable information outside predefined fields (contacts, taxes, notes, terms)"
    )
    full_text: str = Field(
        default="",
        description="Complete recovered OCR/PDF text for document preview"
    )
    pages: List[Dict[str, Any]] = Field(
        default_factory=list,
        description="Page-by-page extracted content for multipage document preview"
    )
    tables: List[Dict[str, Any]] = Field(
        default_factory=list,
        description="Detected tabular line items where available"
    )
    field_confidence: Dict[str, float] = Field(
        default_factory=dict,
        description="Field-level extraction confidence scores"
    )
    warnings: List[str] = Field(default_factory=list)
    errors: List[str] = Field(default_factory=list)


class ClassificationResponse(BaseModel):
    success: bool
    document_type: DocumentTypeEnum
    workflow_category: Optional[str] = None
    confidence: Optional[float] = Field(None, ge=0.0, le=1.0)
    ocr_confidence: Optional[float] = Field(
        None, ge=0.0, le=1.0,
        description="Raw OCR text-recognition confidence"
    )
    extraction_confidence: Optional[float] = Field(
        None, ge=0.0, le=1.0,
        description="Structured field-extraction completeness/confidence"
    )
    inferred_fields: List[str] = Field(
        default_factory=list,
        description="Fields inferred from product/document context rather than explicitly labeled"
    )
    uncertain_fields: List[str] = Field(
        default_factory=list,
        description="Fields with low OCR confidence or ambiguous characters requiring review"
    )
    requires_review: bool = False
    reasons: Optional[str] = None
    warnings: List[str] = Field(default_factory=list)
    errors: List[str] = Field(default_factory=list)


class ValidationResponse(BaseModel):
    success: bool
    is_valid: bool
    document_type: DocumentTypeEnum
    validated_data: Dict[str, Any] = Field(default_factory=dict)
    warnings: List[str] = Field(default_factory=list)
    errors: List[str] = Field(default_factory=list)


class EmbeddingResponse(BaseModel):
    success: bool
    model: str
    dimensions: int
    embeddings: List[List[float]]
    count: int


class SimilarityResult(BaseModel):
    document: str
    index: int
    score: float


class SimilaritySearchResponse(BaseModel):
    success: bool
    query: str
    results: List[SimilarityResult]


class HealthResponse(BaseModel):
    status: str = "ok"
    service: str = "proofnest-ai-service"
    version: str = "1.0.0"
    environment: str
    tesseract_available: bool
    tesseract_path: Optional[str] = None
    embedding_provider: str
    embedding_model: str
    openrouter_configured: bool
    openrouter_model: str


class ChatResponse(BaseModel):
    success: bool
    reply: str
    sources: List[str] = Field(default_factory=list, description="Referenced document segments, line numbers, or records")
    source_details: List[Dict[str, Any]] = Field(default_factory=list, description="Structured source metadata for UI attribution")
    confidence: float = Field(default=1.0, ge=0.0, le=1.0)
    is_grounded: bool = Field(default=True, description="Whether answer is strictly grounded in provided context")
    used_fallback: bool = Field(default=False, description="Whether local grounded fallback was used instead of external LLM")
    provider_status: str = Field(default="fallback", description="'llm' when OpenRouter succeeded, 'fallback' when local grounded engine was used")
    warnings: List[str] = Field(default_factory=list)
    errors: List[str] = Field(default_factory=list)
