# ProofNest
### Every Purchase, Safely Organized.

**One Product. One Place. Complete History.**

ProofNest is a product lifecycle management platform designed to help users organize, manage, and track everything related to their purchased products in one centralized application.

From purchase invoices and warranty information to product manuals, repair records, and maintenance history, ProofNest provides a structured way to manage the complete lifecycle of owned products.

The platform combines document management, invoice OCR, AI-powered assistance, and intelligent document retrieval to make product ownership simpler and more organized.

---

## Table of Contents

1. About ProofNest
2. Key Features
3. Technology Stack
4. System Architecture
5. Invoice OCR
6. AI Assistant
7. Embeddings and Semantic Search
8. Database and Storage
9. Security
10. Installation and Setup
11. Environment Configuration
12. Running the Application
13. Project Roadmap
14. Future Enhancements

---

## 1. About ProofNest

Managing product-related information across different applications, emails, and physical documents can become difficult.

Purchase invoices get misplaced, warranty periods are forgotten, manuals become difficult to locate, and repair expenses are rarely tracked consistently.

ProofNest addresses these problems by bringing product-related information into one organized digital platform.

Each product has its own centralized record containing its purchase information, invoices, warranty details, manuals, repair history, and associated documents.

### Our Vision

To create a centralized product management ecosystem where users can access the complete history of every product they own.

---

## 2. Key Features

### Product Management
- Add and manage purchased products.
- Maintain product details and specifications.
- Organize products in a centralized inventory.
- Associate documents with individual products.

### Document Management
- Upload and manage purchase invoices.
- Store product manuals and warranty documents.
- Maintain organized product-related records.
- Securely store original documents.

### Invoice OCR
- Upload invoice documents.
- Extract text from PDF invoices and supported images.
- Display extracted text for user review.
- Preserve the original uploaded invoice.
- Allow users to inspect extracted information before proceeding.

### Warranty Management
- Maintain product warranty information.
- Track warranty expiration dates.
- Organize warranty-related documents.
- Support warranty reminder functionality.

### Repair and Maintenance Tracking
- Maintain product repair history.
- Record repair information and expenses.
- Associate repair bills and supporting documents with products.

### AI Assistant
- Provide an AI-powered conversational interface.
- Support product-related questions.
- Prepare for document-grounded question answering.
- Use OpenRouter as the configurable language model provider.

### Local Embeddings
- Generate text embeddings locally.
- Use the `sentence-transformers/all-MiniLM-L6-v2` model.
- Produce 384-dimensional embedding vectors.
- Prepare documents for semantic search and retrieval.

### Notifications
- Schedule warranty and deadline reminders.
- Support reminder scheduling using the Asia/Kolkata timezone.
- Organize important product-related notifications.

---

## 3. Technology Stack

| Component | Technology |
|---|---|
| Frontend | React 18 |
| Language | JavaScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| Routing | React Router |
| HTTP Client | Axios |
| Backend | Node.js |
| Backend Framework | Express.js |
| Database | MongoDB Atlas |
| ODM | Mongoose |
| File Storage | MongoDB GridFS |
| Authentication | JWT |
| Password Hashing | bcryptjs |
| OCR | Local PDF extraction and Tesseract OCR |
| Embeddings | Hugging Face Transformers.js |
| Embedding Model | all-MiniLM-L6-v2 |
| AI Language Model | OpenRouter |
| Vector Search | MongoDB Atlas Vector Search |

---

## 4. System Architecture

ProofNest follows a frontend-backend architecture.

**Frontend Layer**
- React application.
- Responsive user interface.
- Product and document management.
- Invoice upload and OCR review.
- AI Assistant interface.

**Backend Layer**
- Express REST APIs.
- Authentication and authorization.
- Document processing.
- OCR services.
- Embedding generation.
- AI Assistant services.
- Notification scheduling.

**Data Layer**
- MongoDB Atlas for application data.
- MongoDB GridFS for original documents.
- MongoDB collections for products, users, documents, repairs, conversations, and other application records.
- MongoDB Atlas Vector Search for semantic retrieval.

**AI Layer**
- Local embedding generation.
- OpenRouter language model integration.
- Document retrieval and AI-assisted question answering as the RAG functionality is implemented.

---

## 5. Invoice OCR

ProofNest includes an internal invoice text extraction pipeline.

### Processing Workflow

1. User uploads an invoice.
2. Backend validates the uploaded file.
3. Original document is stored in MongoDB GridFS.
4. Text is extracted from the PDF or image using the appropriate local extraction engine.
5. Extracted text is returned to the frontend.
6. User reviews the extracted content.

### Important Design Principle

OCR extraction and product creation are separate operations.

ProofNest does not automatically create or update product records simply because text was extracted from an invoice.

The user remains in control of reviewing and confirming information.

---

## 6. AI Assistant

ProofNest is designed to include an AI Assistant that helps users interact with their product-related information.

Potential capabilities include:

- Answering questions about purchased products.
- Understanding invoice contents.
- Finding warranty-related information.
- Locating relevant product manuals.
- Reviewing repair history.
- Retrieving information from uploaded documents.

OpenRouter provides access to configurable language models through the backend.

API credentials are maintained securely on the server and are never exposed to the frontend.

---

## 7. Embeddings and Semantic Search

ProofNest uses local embedding generation to prepare document content for semantic search.

### Embedding Configuration

| Property | Configuration |
|---|---|
| Provider | Local |
| Library | @huggingface/transformers |
| Model | sentence-transformers/all-MiniLM-L6-v2 |
| Dimensions | 384 |
| API Key | Not required for local inference |

### Planned Processing Pipeline

1. Extract text from documents.
2. Clean and preprocess the text.
3. Divide documents into smaller chunks.
4. Generate embeddings locally.
5. Store embedding vectors.
6. Retrieve relevant document chunks through vector search.
7. Supply relevant context to the AI Assistant.

This architecture provides the foundation for Retrieval-Augmented Generation (RAG).

---

## 8. Database and Storage

ProofNest uses MongoDB Atlas as its primary database.

MongoDB GridFS is used to store uploaded files.

The application includes data models for managing:

- Users
- Products
- Documents
- Repairs
- Notifications
- Conversations
- Messages
- Document chunks

MongoDB Atlas Vector Search is intended for semantic document retrieval.

The embedding vector index must use the same dimensions as the selected embedding model.

---

## 9. Security

Security is an important part of ProofNest.

The application incorporates:

- JWT-based authentication.
- Short-lived access tokens.
- Refresh token rotation.
- HttpOnly refresh token cookies.
- Password hashing using bcrypt.
- Authenticated API endpoints.
- Document ownership validation.
- Secure file storage.
- Backend-only API credentials.
- Input validation and error handling.

Private product information and documents must remain accessible only to their authorized owners.

---

## 10. Installation and Setup

### Prerequisites

Install the following:

- Node.js
- npm
- MongoDB Atlas account
- Git
- Tesseract OCR if using local OCR for scanned invoices

### Clone the Repository

```bash
git clone https://github.com/parthivaboggavarapu/ProofNest.git

cd ProofNest
```

### Backend Setup

```bash
cd backend

npm install
```

Configure the backend environment variables using the provided `.env.example` file.

### Frontend Setup

Open another terminal:

```bash
cd frontend

npm install
```

Configure the frontend environment according to the provided frontend example configuration.

---

## 11. Environment Configuration

Create the appropriate backend `.env` file.

Example configuration:

```env
# Application
NODE_ENV=development
PORT=5000

# Database
MONGO_URI=

# Authentication
JWT_ACCESS_SECRET=
JWT_REFRESH_SECRET=

# OCR
OCR_ENGINE=

# AI Assistant
OPENROUTER_API_KEY=
OPENROUTER_MODEL=
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1

# Embeddings
EMBEDDING_PROVIDER=local
EMBEDDING_API_KEY=
EMBEDDING_MODEL=sentence-transformers/all-MiniLM-L6-v2
```

Use the actual variable names required by the backend implementation.

Never commit real environment files, database credentials, authentication secrets, or API keys to GitHub.

---

## 12. Running the Application

### Start the Backend

```bash
cd backend

npm run dev
```

The backend runs on the configured port, normally:

`http://localhost:5000`

### Start the Frontend

Open another terminal:

```bash
cd frontend

npm run dev
```

Vite normally provides the frontend at:

`http://localhost:5173`

Use the actual local URL printed by Vite.

---

## 13. Project Roadmap

ProofNest is being developed incrementally.

### Core Platform
- [x] Express backend foundation
- [x] MongoDB Atlas integration
- [x] JWT authentication foundation
- [x] GridFS document storage foundation
- [x] Product and document management foundation
- [x] Backend automated test foundation

### Document Intelligence
- [ ] Internal invoice OCR pipeline verification
- [ ] Scanned invoice OCR verification
- [ ] Extracted text review interface
- [ ] Structured invoice data extraction
- [ ] User-confirmed product information

### AI and Semantic Search
- [ ] Local embedding service verification
- [ ] Document chunk embedding and storage
- [ ] MongoDB Atlas Vector Search integration
- [ ] AI Assistant end-to-end integration
- [ ] Retrieval-Augmented Generation
- [ ] Context-aware document question answering

### Product Lifecycle Management
- [ ] Complete warranty management
- [ ] Automated product reminders
- [ ] Repair and maintenance tracking enhancements
- [ ] Advanced product analytics

---

## 14. Future Enhancements

Potential future improvements include:

- Intelligent invoice data extraction.
- Automatic document categorization.
- Advanced semantic document search.
- Context-aware AI recommendations.
- Warranty claim assistance.
- Product maintenance suggestions.
- Improved repair cost analytics.
- More advanced product lifecycle insights.

---

## Project Philosophy

**One Product. One Place. Complete History.**

ProofNest aims to make product ownership easier by bringing every important document, purchase detail, warranty record, and repair history together in one intelligent platform.

---

**ProofNest — Every Purchase, Safely Organized.**
