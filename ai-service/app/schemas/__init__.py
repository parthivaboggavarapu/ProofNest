"""Schemas package exports."""

from app.schemas.document import (
    DocumentTypeEnum,
    InvoiceData,
    ReceiptData,
    WarrantyCardData,
    InsuranceData,
    BillData,
    CertificateData,
    GenericDocumentData
)
from app.schemas.request import (
    TextClassifyRequest,
    ValidateDataRequest,
    EmbeddingRequest,
    SimilaritySearchRequest
)
from app.schemas.response import (
    BaseAiResponse,
    ClassificationResponse,
    ValidationResponse,
    EmbeddingResponse,
    SimilaritySearchResponse,
    HealthResponse
)

__all__ = [
    "DocumentTypeEnum",
    "InvoiceData",
    "ReceiptData",
    "WarrantyCardData",
    "InsuranceData",
    "BillData",
    "CertificateData",
    "GenericDocumentData",
    "TextClassifyRequest",
    "ValidateDataRequest",
    "EmbeddingRequest",
    "SimilaritySearchRequest",
    "BaseAiResponse",
    "ClassificationResponse",
    "ValidationResponse",
    "EmbeddingResponse",
    "SimilaritySearchResponse",
    "HealthResponse"
]
