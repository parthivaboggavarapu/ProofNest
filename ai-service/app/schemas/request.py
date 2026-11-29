"""Request schemas for AI service endpoints."""

from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field
from app.schemas.document import DocumentTypeEnum


class TextClassifyRequest(BaseModel):
    text: str = Field(..., min_length=1, description="Raw document text to classify")


class ValidateDataRequest(BaseModel):
    document_type: DocumentTypeEnum
    data: Dict[str, Any] = Field(..., description="Key-value extracted document fields")


class EmbeddingRequest(BaseModel):
    texts: List[str] = Field(..., min_length=1, description="List of strings to embed")
    model: Optional[str] = None


class SimilaritySearchRequest(BaseModel):
    query: str
    documents: List[str]
    top_k: Optional[int] = 5


class ChatMessage(BaseModel):
    role: str = Field(..., description="'user', 'assistant', or 'system'")
    content: str = Field(..., description="Message text")


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, description="User prompt or question")
    conversation_id: Optional[str] = Field(None, description="Optional conversation tracking ID")
    document_id: Optional[str] = Field(None, description="Optional document tracking ID")
    document_context: Optional[Dict[str, Any]] = Field(
        None,
        description="Uploaded document metadata and content (full_text, extracted_data, additional_data)"
    )
    history: Optional[List[ChatMessage]] = Field(
        default_factory=list,
        description="Conversation history leading up to this message"
    )
