"""Main FastAPI application entry point for ProofNest AI Service."""

import asyncio
import hmac
import logging
import time
from contextlib import asynccontextmanager
from typing import Optional
from weakref import WeakKeyDictionary
from fastapi import FastAPI, UploadFile, File, Form, Depends, HTTPException, Header, status, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from app.config import settings
from app.schemas.document import DocumentTypeEnum
from app.schemas.request import (
    TextClassifyRequest,
    ValidateDataRequest,
    EmbeddingRequest,
    SimilaritySearchRequest,
    ChatRequest
)
from app.schemas.response import (
    BaseAiResponse,
    ClassificationResponse,
    ValidationResponse,
    EmbeddingResponse,
    SimilaritySearchResponse,
    HealthResponse,
    ChatResponse
)
from app.services.extraction_service import extraction_service
from app.services.classifier_service import classifier_service
from app.services.warranty_service import warranty_service
from app.services.embedding_service import embedding_service, EmbeddingUnavailableError
from app.services.ocr_service import ocr_service
from app.services.openrouter_service import openrouter_service
from app.services.chat_service import chat_service
from app.utils.security import redact_secrets, sanitize_filename

# Configure logging
logging.basicConfig(
    level=getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("proofnest-ai-service")

MAX_CONCURRENT_EXTRACTIONS = 2
_extraction_semaphores: "WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Semaphore]" = WeakKeyDictionary()


def _get_extraction_semaphore() -> asyncio.Semaphore:
    loop = asyncio.get_running_loop()
    sem = _extraction_semaphores.get(loop)
    if sem is None:
        sem = asyncio.Semaphore(MAX_CONCURRENT_EXTRACTIONS)
        _extraction_semaphores[loop] = sem
    return sem


async def _run_bounded_extraction(
    file_bytes: bytes,
    filename: str,
    provided_doc_type: Optional[DocumentTypeEnum] = None,
    user_api_key: Optional[str] = None,
) -> dict:
    """Offloads CPU-heavy PDF/OCR extraction to a worker thread with bounded concurrency."""
    started_at = time.perf_counter()
    semaphore = _get_extraction_semaphore()
    try:
        async with semaphore:
            result = await run_in_threadpool(
                extraction_service.process_file_pipeline,
                file_bytes=file_bytes,
                filename=filename,
                provided_doc_type=provided_doc_type,
                user_api_key=user_api_key,
            )
        elapsed_ms = round((time.perf_counter() - started_at) * 1000, 1)
        if result.get("success"):
            logger.info(
                "Document extraction completed in %.1fms (type=%s, warnings=%d)",
                elapsed_ms,
                getattr(result.get("document_type"), "value", result.get("document_type")),
                len(result.get("warnings") or []),
            )
        else:
            logger.warning(
                "Document extraction returned failure in %.1fms (errors=%d)",
                elapsed_ms,
                len(result.get("errors") or []),
            )
        return result
    except Exception as exc:
        elapsed_ms = round((time.perf_counter() - started_at) * 1000, 1)
        logger.error(
            "Document extraction crashed after %.1fms: %s",
            elapsed_ms,
            redact_secrets(str(exc)),
        )
        raise


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup and shutdown lifecycle."""
    logger.info("Initializing ProofNest AI Service...")
    logger.info(f"Environment: {settings.ENVIRONMENT}")
    logger.info(f"Tesseract OCR Available: {ocr_service.is_available()} (Path: {ocr_service.tesseract_path})")
    logger.info(f"OpenRouter Configured: {openrouter_service.is_configured()} (Model: {settings.OPENROUTER_MODEL})")
    logger.info(f"Embedding Provider: {settings.EMBEDDING_PROVIDER} (Model: {settings.EMBEDDING_MODEL})")
    yield
    logger.info("Shutting down ProofNest AI Service.")


app = FastAPI(
    title="ProofNest AI Service",
    description="Document classification, metadata extraction, OCR, and warranty tracking microservice.",
    version="1.0.0",
    docs_url="/docs" if not settings.is_production() else None,
    redoc_url="/redoc" if not settings.is_production() else None,
    lifespan=lifespan
)

# CORS Configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


def verify_api_key(x_api_key: Optional[str] = Header(None)):
    """Verifies service-to-service secret header using constant-time comparison."""
    expected_key = settings.AI_SERVICE_API_KEY
    if settings.is_production() and not expected_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Service-to-service authentication is not configured."
        )
    if expected_key:
        if not x_api_key or not hmac.compare_digest(x_api_key, expected_key):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or missing service-to-service API key."
            )
    return True


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Global defensive exception handler preventing stack traces and secret leakages."""
    clean_msg = redact_secrets(str(exc))
    logger.error(f"Unhandled error on {request.url.path}: {clean_msg}", exc_info=not settings.is_production())
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "success": False,
            "document_type": DocumentTypeEnum.UNKNOWN.value,
            "confidence": 0.0,
            "requires_review": True,
            "extracted_data": {},
            "warnings": [],
            "errors": [f"An unexpected internal error occurred: {clean_msg}"]
        }
    )


# ==========================================
# API Endpoints
# ==========================================

@app.get("/health", response_model=HealthResponse, tags=["System"])
async def health_check():
    """Returns minimal operational status without disclosing secrets or filesystem paths."""
    return HealthResponse(
        status="ok",
        service="proofnest-ai-service",
        version="1.0.0",
        environment=settings.ENVIRONMENT,
        tesseract_available=ocr_service.is_available(),
        tesseract_path=None,
        embedding_provider=settings.EMBEDDING_PROVIDER,
        embedding_model=settings.EMBEDDING_MODEL,
        openrouter_configured=openrouter_service.is_configured(),
        openrouter_model=settings.OPENROUTER_MODEL if openrouter_service.is_configured() else ""
    )


@app.post("/ai/extract", response_model=BaseAiResponse, tags=["Document Processing"])
async def extract_document(
    file: UploadFile = File(..., description="Document PDF or image file"),
    document_type: Optional[str] = Form(None, description="Optional override category"),
    x_user_openrouter_key: Optional[str] = Header(None, alias="X-User-OpenRouter-Key"),
    _: bool = Depends(verify_api_key)
):
    """
    Main document extraction endpoint.
    Processes uploaded PDF or image, detects text / OCR, classifies, extracts fields, and validates dates.
    """
    try:
        content = await file.read()
        filename = sanitize_filename(file.filename or "uploaded_document")

        doc_type_enum: Optional[DocumentTypeEnum] = None
        if document_type:
            try:
                doc_type_enum = DocumentTypeEnum(document_type.upper().strip())
            except ValueError:
                pass

        result = await _run_bounded_extraction(
            file_bytes=content,
            filename=filename,
            provided_doc_type=doc_type_enum,
            user_api_key=x_user_openrouter_key,
        )
        return BaseAiResponse(**result)
    finally:
        await file.close()


@app.post("/ai/classify", response_model=ClassificationResponse, tags=["Document Processing"])
async def classify_document(
    request: Request,
    file: Optional[UploadFile] = File(None),
    text: Optional[str] = Form(None),
    x_user_openrouter_key: Optional[str] = Header(None, alias="X-User-OpenRouter-Key"),
    _: bool = Depends(verify_api_key)
):
    """
    Classifies a document into one of 8 categories (INVOICE, RECEIPT, WARRANTY_CARD, etc.).
    Accepts either an uploaded file, form text, or JSON payload.
    """
    content_type = request.headers.get("content-type", "")

    # Handle JSON request body
    if "application/json" in content_type:
        body = await request.json()
        raw_text = body.get("text", "")
        if not raw_text:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="JSON payload must contain a non-empty 'text' field."
            )
        res = classifier_service.classify(raw_text)
        return ClassificationResponse(**res)

    # Handle multipart file or form text
    if file:
        try:
            content = await file.read()
            filename = sanitize_filename(file.filename or "uploaded_file")
            res = await _run_bounded_extraction(
                file_bytes=content,
                filename=filename,
                user_api_key=x_user_openrouter_key,
            )
            return ClassificationResponse(
                success=res["success"],
                document_type=res["document_type"],
                confidence=res["confidence"],
                requires_review=res["requires_review"],
                reasons="File classification completed",
                warnings=res["warnings"],
                errors=res["errors"]
            )
        finally:
            await file.close()

    if text:
        res = classifier_service.classify(text)
        return ClassificationResponse(**res)

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Either a document file or JSON text payload must be provided."
    )


@app.post("/ai/validate", response_model=ValidationResponse, tags=["Validation"])
async def validate_extracted_data(
    payload: ValidateDataRequest,
    _: bool = Depends(verify_api_key)
):
    """
    Validates and normalizes structured document fields and recalculates warranty dates.
    Ensures deterministic data contracts between AI service and Node.js backend.
    """
    post_res = warranty_service.post_process_extracted_data(
        doc_type=payload.document_type,
        raw_data=payload.data
    )

    is_valid = True
    errors = []

    # Basic completeness checks
    if payload.document_type == DocumentTypeEnum.INVOICE:
        if not post_res["normalized_data"].get("purchase_amount") and not post_res["normalized_data"].get("merchant"):
            errors.append("Invoice is missing both merchant name and purchase amount.")
            is_valid = False

    return ValidationResponse(
        success=True,
        is_valid=is_valid,
        document_type=payload.document_type,
        validated_data=post_res["normalized_data"],
        warnings=post_res["warnings"],
        errors=errors
    )


@app.post("/ai/embeddings", response_model=EmbeddingResponse, tags=["Embeddings"])
async def generate_embeddings(
    payload: EmbeddingRequest,
    x_user_openrouter_key: Optional[str] = Header(None, alias="X-User-OpenRouter-Key"),
    _: bool = Depends(verify_api_key)
):
    """
    Generates dense vector embeddings using a configured genuine provider.
    Returns 503 when embeddings are disabled or unconfigured.
    """
    try:
        res = embedding_service.embed_texts(payload.texts, user_api_key=x_user_openrouter_key)
        return EmbeddingResponse(
            success=True,
            model=res["model"],
            dimensions=res["dimensions"],
            embeddings=res["embeddings"],
            count=len(res["embeddings"])
        )
    except EmbeddingUnavailableError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(e)
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Embedding generation failed: {redact_secrets(str(e))}"
        )


@app.post("/ai/similarity", response_model=SimilaritySearchResponse, tags=["Embeddings"])
async def semantic_search(
    payload: SimilaritySearchRequest,
    x_user_openrouter_key: Optional[str] = Header(None, alias="X-User-OpenRouter-Key"),
    _: bool = Depends(verify_api_key)
):
    """Ranks candidate documents against a search query using cosine similarity."""
    try:
        results = embedding_service.search_similar_documents(
            query=payload.query,
            documents=payload.documents,
            top_k=payload.top_k or 5,
            user_api_key=x_user_openrouter_key
        )
        return SimilaritySearchResponse(
            success=True,
            query=payload.query,
            results=results
        )
    except EmbeddingUnavailableError as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(e)
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Semantic search failed: {redact_secrets(str(e))}"
        )


@app.post("/ai/chat", response_model=ChatResponse, tags=["Conversational AI"])
async def chat_with_assistant(
    payload: ChatRequest,
    x_user_openrouter_key: Optional[str] = Header(None, alias="X-User-OpenRouter-Key"),
    _: bool = Depends(verify_api_key)
):
    """
    Conversational AI assistant endpoint.
    Answers general user queries or grounded document questions using extracted context
    and the authenticated user's request-scoped OpenRouter API key.
    """
    history_dicts = [{"role": h.role, "content": h.content} for h in payload.history] if payload.history else []
    res = chat_service.process_chat(
        message=payload.message,
        document_context=payload.document_context,
        history=history_dicts,
        conversation_id=payload.conversation_id,
        user_api_key=x_user_openrouter_key
    )
    if not res.get("success") and res.get("errors"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=res["errors"][0]
        )
    return ChatResponse(**res)
