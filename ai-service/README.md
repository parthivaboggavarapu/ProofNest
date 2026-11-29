# ProofNest AI Service

ProofNest AI Service is a high-performance Python FastAPI microservice responsible for document classification, OCR text extraction, zero-hallucination entity extraction, deterministic date & warranty calculation, and vector embeddings.

---

## 1. Architecture Overview

ProofNest AI Service is decoupled from direct database access and user authentication. It serves as an isolated processing engine for the Node.js Express backend.

```
+-----------------------------------------------------------------------------------------+
|                                    PROOFNEST ARCHITECTURE                               |
+-----------------------------------------------------------------------------------------+
|                                                                                         |
|  [ React Frontend ]  <--->  [ Node.js Express Backend ]  <--->  [ MongoDB Atlas ]       |
|                                        |                                                |
|                                        v  HTTP REST (Internal)                          |
|                             [ Python FastAPI AI Service ]                               |
|                               /             |            \                              |
|                              v              v             v                             |
|                         [Tesseract]   [OpenRouter]   [Embeddings]                       |
|                         (Local OCR)    (Vision/LLM)  (Local / API)                      |
+-----------------------------------------------------------------------------------------+
```

### Core Responsibilities
1. **Document Ingestion:** Validates file magic bytes (PDF, JPEG, PNG, WEBP) and enforces size & page limits.
2. **OCR Engine:** Extracts text from scanned PDFs and images using local Tesseract OCR with image preprocessing (contrast enhancement, grayscale, EXIF orientation).
3. **Document Classification:** Categorizes documents into 8 standardized types (`INVOICE`, `RECEIPT`, `WARRANTY_CARD`, `INSURANCE`, `BILL`, `CERTIFICATE`, `OTHER`, `UNKNOWN`).
4. **Information Extraction:** Zero-hallucination extraction via OpenRouter LLM (`nvidia/nemotron-3.5-super-vl:free` by default) with deterministic fallback extractors.
5. **Deterministic Warranty Engine:** Computes warranty expiration dates using calendar arithmetic (month-end clamping, leap year boundaries, explicit date precedence).
6. **Vector Embeddings & Semantic Search:** Generates 384-dimensional dense vectors for semantic document retrieval.

---

## 2. Prerequisites & Installation

### Windows PowerShell Setup

1. **Python 3.10+** (Tested on Python 3.14)
2. **Tesseract OCR (Windows):**
   Install Tesseract OCR (e.g. from UB-Mannheim installer) to `C:\Program Files\Tesseract-OCR\tesseract.exe`.
   The service automatically detects this default path.

```powershell
# Navigate to the AI service directory
cd C:\Users\parth\Downloads\proofnest\ProofNest\ai-service

# Create and activate virtual environment (optional but recommended)
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# Install dependencies
pip install -r requirements.txt
```

---

## 3. Environment Configuration

Copy `.env.example` to `.env`:

```powershell
Copy-Item .env.example .env
```

### Configuration Parameters

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `HOST` | `127.0.0.1` | HTTP bind host |
| `PORT` | `8000` | HTTP bind port |
| `ENVIRONMENT` | `development` | `development` or `production` (disables Swagger in prod) |
| `AI_SERVICE_API_KEY` | *(empty)* | Optional service-to-service header (`X-API-Key`) |
| `OPENROUTER_API_KEY` | *(your key)* | OpenRouter Bearer authentication key |
| `OPENROUTER_MODEL` | `nvidia/nemotron-3.5-super-vl:free` | Model slug for vision and extraction |
| `OPENROUTER_BASE_URL`| `https://openrouter.ai/api/v1` | OpenRouter endpoint |
| `TESSERACT_PATH` | `C:\Program Files\Tesseract-OCR\tesseract.exe` | Path to tesseract executable |
| `EMBEDDING_PROVIDER` | `local` | `local` (384-dim) or `openrouter` (1024-dim) |
| `EMBEDDING_MODEL` | `sentence-transformers/all-MiniLM-L6-v2` | Embedding model identifier |
| `MAX_UPLOAD_SIZE_BYTES` | `10485760` (10MB) | File size boundary |
| `MAX_PDF_PAGES` | `15` | Maximum PDF pages processed |
| `CORS_ORIGINS` | `http://localhost:4000,http://localhost:5173` | Allowed CORS origins |

---

## 4. Running the Service

### Development Mode with Hot Reload

```powershell
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Interactive API documentation will be available at:
`http://127.0.0.1:8000/docs`

---

## 5. API Endpoints

### 5.1 `GET /health`
Returns system operational state, OCR availability, and model configurations.

**Response (200 OK):**
```json
{
  "status": "ok",
  "service": "proofnest-ai-service",
  "version": "1.0.0",
  "environment": "development",
  "tesseract_available": true,
  "tesseract_path": "C:\\Program Files\\Tesseract-OCR\\tesseract.exe",
  "embedding_provider": "local",
  "embedding_model": "sentence-transformers/all-MiniLM-L6-v2",
  "openrouter_configured": true,
  "openrouter_model": "nvidia/nemotron-3.5-super-vl:free"
}
```

### 5.2 `POST /ai/extract`
Extracts structured metadata from an uploaded file (PDF or image).

**Request:** `multipart/form-data`
- `file`: Binary file upload
- `document_type`: (Optional) Category override (`INVOICE`, `RECEIPT`, etc.)

**Response (200 OK):**
```json
{
  "success": true,
  "document_type": "INVOICE",
  "confidence": 0.95,
  "requires_review": false,
  "extracted_data": {
    "merchant": "Acme Electronics Store",
    "brand": null,
    "product_name": "UltraBook Pro 15",
    "product_category": null,
    "purchase_date": "2024-05-15",
    "invoice_number": "INV-9021",
    "purchase_amount": 1250.0,
    "currency": "USD",
    "warranty_details": "24 Months Manufacturer Warranty",
    "warranty_duration_months": 24,
    "warranty_start_date": "2024-05-15",
    "calculated_expiry_date": "2026-05-15"
  },
  "warnings": [],
  "errors": []
}
```

### 5.3 `POST /ai/classify`
Classifies a document from either an uploaded file or JSON text.

**Request:** `application/json`
```json
{
  "text": "Electricity Utility Bill Account #9921 Due Date 2024-05-15 Amount: $50"
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "document_type": "BILL",
  "confidence": 0.8,
  "requires_review": false,
  "reasons": "Strong match for BILL indicators.",
  "warnings": [],
  "errors": []
}
```

### 5.4 `POST /ai/validate`
Validates entity types, normalizes currencies, and evaluates warranty expiration dates deterministically.

**Request:** `application/json`
```json
{
  "document_type": "INVOICE",
  "data": {
    "merchant": "Target",
    "purchase_date": "2024-03-01",
    "warranty_duration": "12 months",
    "purchase_amount": "$450.00",
    "currency": "$"
  }
}
```

**Response (200 OK):**
```json
{
  "success": true,
  "is_valid": true,
  "document_type": "INVOICE",
  "validated_data": {
    "merchant": "Target",
    "purchase_date": "2024-03-01",
    "warranty_duration": "12 months",
    "purchase_amount": 450.0,
    "currency": "USD",
    "warranty_duration_months": 12,
    "warranty_start_date": "2024-03-01",
    "calculated_expiry_date": "2025-03-01"
  },
  "warnings": [],
  "errors": []
}
```

### 5.5 `POST /ai/embeddings`
Generates dense vector embeddings for input strings.

**Request:** `application/json`
```json
{
  "texts": ["Sample document chunk 1", "Sample document chunk 2"]
}
```

### 5.6 `POST /ai/similarity`
Ranks candidate documents against a search query using cosine similarity.

**Request:** `application/json`
```json
{
  "query": "phone repair invoice",
  "documents": [
    "grocery receipt",
    "iPhone repair bill at Apple Store",
    "monthly water bill"
  ],
  "top_k": 2
}
```

---

## 6. Backend Integration Guide (Node.js)

To connect the existing Node.js Express backend to the AI Service:

1. **Configure Environment:** In `backend/.env`, set:
   ```env
   AI_SERVICE_URL=http://127.0.0.1:8000
   AI_SERVICE_API_KEY=your-shared-internal-secret
   ```
2. **Document Upload Handler:** When a user uploads a document in `documentController.js`:
   ```javascript
   const FormData = require('form-data');
   const axios = require('axios');

   async function processUploadedDocument(fileBuffer, originalName, mimeType) {
     const form = new FormData();
     form.append('file', fileBuffer, { filename: originalName, contentType: mimeType });

     const response = await axios.post(`${process.env.AI_SERVICE_URL}/ai/extract`, form, {
       headers: {
         ...form.getHeaders(),
         'X-API-Key': process.env.AI_SERVICE_API_KEY || ''
       },
       timeout: 35000
     });

     return response.data; // Standard BaseAiResponse envelope
   }
   ```
3. **Database Independence:** The AI service never accesses MongoDB directly. All persistence is handled by the Express backend.

---

## 7. Testing & Verification

Run the complete test suite:

```powershell
python -m pytest -v
```

All 56 unit and end-to-end integration tests execute offline using deterministic synthetic fixtures with zero paid API costs.
