# ProofNest — Deployment & Infrastructure Guide

---

## 1. Production Architecture Overview

ProofNest is designed for low operational overhead and reliable scaling using modern PaaS (Platform as a Service) and cloud database infrastructure:

```
[Users / Browsers]
       │
       ▼ (HTTPS / TLS 1.3)
[Cloudflare CDN / Edge Proxy]
       │
       ├─────────────────────────────────┐
       ▼ (Static Assets)                 ▼ (/api/*)
[Frontend: Vercel / Netlify]    [Backend: Render / Railway / Docker]
                                         │
                 ┌───────────────────────┼───────────────────────┐
                 ▼                       ▼                       ▼
      [MongoDB Atlas Replica]   [Encrypted Storage: S3]   [Third-Party APIs]
```

- **Frontend:** Deployed as a static SPA bundle to Vercel or Netlify with global edge CDN caching.
- **Backend:** Deployed as a containerized Node.js service on Render, Railway, or AWS ECS.
- **Database:** Fully managed MongoDB Atlas M10+ replica set with automated point-in-time recovery.
- **Object Storage:** AWS S3 or Cloudflare R2 bucket with server-side encryption (SSE-S3) and private access control lists (ACLs).

---

## 2. Docker Containerization Blueprint

### 2.1 Backend Dockerfile (`backend/Dockerfile`)
```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000
COPY --from=builder /app ./
USER node
EXPOSE 4000
CMD ["node", "src/server.js"]
```

### 2.2 Frontend Dockerfile (For self-hosted Nginx deployment)
```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine AS runner
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

---

## 3. Database Provisioning & Atlas Configuration

1. **Cluster Tier:** Minimum M0 (Free Tier for dev/staging), M10+ for production.
2. **Network Access:** IP Access List restricted to backend PaaS outgoing IP addresses or VPC peering.
3. **Automated Backups:** Daily snapshots with 7-day retention.
4. **Database Indexes:** Mongoose automatically ensures indexes on boot in non-production; for production, indexes are applied via migration scripts in `scripts/db-indexes.js`.

---

## 4. Continuous Integration / Continuous Deployment (CI/CD)

The GitHub Actions workflow (`.github/workflows/ci.yml`) runs on every push and pull request to `main`:

```yaml
name: ProofNest CI Pipeline

on:
  push:
    branches: [ main ]
  pull_request:
    branches: [ main ]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout Code
        uses: actions/checkout@v4

      - name: Set up Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'npm'

      - name: Install Root & Workspace Dependencies
        run: |
          if [ -f package.json ]; then npm ci; fi

      - name: Secret Leak Prevention Check
        run: |
          tracked_env_files=$(git ls-files | grep -E '(^|/)\.env($|\.)' | grep -vE '\.env\.example$' || true)
          if [ -n "$tracked_env_files" ]; then
            echo "Error: Hardcoded secrets detected!"
            exit 1
          fi

      - name: Run Backend Unit & Integration Tests
        run: |
          cd backend && if [ -f package.json ]; then npm test; fi

      - name: Run Frontend Lint & Build
        run: |
          cd frontend && if [ -f package.json ]; then npm run build; fi
```

---

## 5. Production Health Checks & Monitoring

- **Liveness Probe:** `GET /health` returns `200 OK { status: "healthy", uptime: 1042 }`.
- **Readiness Probe:** `GET /health/ready` verifies live connectivity to MongoDB and S3 storage before accepting incoming user traffic.
- **Error Tracking:** Sentry integration for unhandled backend exceptions and frontend crash reporting.

---

## 6. Automated In-App Warranty Reminders via GitHub Actions

Render Free Web Services spin down (sleep) after 15 minutes of inactivity, so in-memory timers cannot run reliably. ProofNest uses a serverless GitHub Actions cron workflow to evaluate expiring warranties and persist in-app notifications in MongoDB.

> **Note:** Outgoing email delivery is disabled in the current release. Reminders are delivered as in-app notifications visible in `/api/notifications`.

### 6.1 GitHub Actions Workflow Setup
The workflow is located at `.github/workflows/warranty-reminders.yml`:
- **Schedule:** Daily at `00:30 UTC` (`06:00 Asia/Kolkata` / IST).
- **Manual Trigger:** Supports `workflow_dispatch` from the Actions tab.
- **Runtime:** Node.js 22 executing `npm run reminders:run` inside `backend/`.
- **Concurrency & Timeout:** Prevents overlapping runs and enforces a 15-minute timeout.

### 6.2 Required GitHub Repository Secret
Navigate to **Settings** > **Secrets and variables** > **Actions** and add:

| Secret Name | Description | Example / Note |
|---|---|---|
| `MONGO_URI` | MongoDB Atlas Production Connection String (`ProofNestCluster` / `proofnest`) | `mongodb+srv://...` |

---

## 7. Render Free ($0) Deployment Configuration

### 7.1 Shared Free Instance Hours & Cold Starts
- Render Free provides **750 free instance hours per month shared across all free web services** in a workspace. Running two separate web services (`backend` and `ai-service`) shares this pool.
- Free services spin down after **15 minutes of inactivity**. The first request after sleep incurs a cold-start delay (typically 30–60 seconds).
- Render Free has **ephemeral local disk**; all uploaded user documents are stored durably in **MongoDB GridFS** (`documents` bucket in the `proofnest` database).

### 7.2 Frontend Static Site
- **Root Directory:** `frontend`
- **Build Command:** `npm ci && npm run build`
- **Publish Directory:** `dist`
- **Environment Variables:**
  - `VITE_API_BASE_URL`: `https://your-backend-service.onrender.com`
  - `VITE_APP_NAME`: `ProofNest`

### 7.3 Node.js Backend Web Service
- **Root Directory:** `backend`
- **Runtime:** Node.js 22
- **Build Command:** `npm ci`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`

**Environment Variables:**

| Variable | Required | Value / Notes |
|---|---|---|
| `NODE_ENV` | Yes | `production` |
| `PORT` | Yes (Render sets automatically) | e.g. `10000` |
| `MONGO_URI` | Yes | `mongodb+srv://...` (`ProofNestCluster` / `proofnest`) |
| `FRONTEND_URL` | Yes | `https://your-frontend-app.onrender.com` |
| `SESSION_SECRET` | Yes | 32+ character random secret |
| `TRUST_PROXY` | Yes | `1` |
| `APP_TIMEZONE` | No | `Asia/Kolkata` (default) |
| `AI_SERVICE_URL` | Yes (for AI features) | `https://your-ai-service.onrender.com` |
| `AI_SERVICE_API_KEY` | Yes (for AI features) | Shared secret matching `ai-service` |
| `AI_SERVICE_TIMEOUT_MS` | No | `30000` (default) |
| `USER_AI_KEY_ENCRYPTION_KEY` | Yes | 64-char hex key (32 bytes) for AES-256-GCM BYOK encryption. **Warning:** losing this key prevents decrypting saved user OpenRouter keys. |

### 7.4 Python AI / OCR Web Service
- **Root Directory:** `ai-service`
- **Runtime:** Docker (`ai-service/Dockerfile`, includes `tesseract-ocr` and runs 1 Uvicorn worker)
- **Health Check Path:** `/health`

**Environment Variables:**

| Variable | Required | Value / Notes |
|---|---|---|
| `ENVIRONMENT` | Yes | `production` |
| `PORT` | Yes (Render sets automatically) | `8000` |
| `HOST` | No | `0.0.0.0` |
| `AI_SERVICE_API_KEY` | Yes | Shared secret matching `backend` (`X-API-Key`) |
| `OPENROUTER_MODEL` | No | `nvidia/nemotron-3.5-super-vl:free` (BYOK: user keys are forwarded per-request via `X-User-OpenRouter-Key`) |
| `OPENROUTER_BASE_URL` | No | `https://openrouter.ai/api/v1` |
| `OPENROUTER_TIMEOUT_SECONDS` | No | `30.0` |
| `OPENROUTER_MAX_RETRIES` | No | `3` |
| `OCR_ENGINE` | No | `tesseract` |
| `EMBEDDING_PROVIDER` | No | `disabled` (default for Render Free; set `openrouter` + key to enable) |
| `EMBEDDING_API_KEY` | No | Optional OpenRouter key for embeddings |
| `EMBEDDING_MODEL` | No | Optional embedding model ID |
| `MAX_UPLOAD_SIZE_BYTES` | No | `10485760` (10 MB) |
| `MAX_PDF_PAGES` | No | `15` |

### 7.4 Optional Atlas Vector Search Index (Future Semantic Search)
Semantic search is disabled by default (`EMBEDDING_PROVIDER=disabled`). If you enable an embedding provider and store document vectors in MongoDB Atlas, create an Atlas Search Vector Index on the target collection:
```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 1024,
      "similarity": "cosine"
    },
    {
      "type": "filter",
      "path": "user"
    }
  ]
}
```

