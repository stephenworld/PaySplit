# PaySplit

PaySplit is a full-stack salary-partitioning and automated disbursement web application (`frontend-web` + `backend-web`). Users verify their identity (via Nigerian BVN/NIN + OTP and self-contained live camera face verification powered by MediaPipe, or international ID document upload with Admin compliance review), receive salary deposits into a Paystack Dedicated Virtual Account or shared Paystack Checkout, and configure priority-ordered fixed or percentage split rules to automatically allocate funds into purpose-based Wallets and external Nigerian bank Beneficiaries.

---

## Live Deployment & Demo

- **Live Frontend (Vercel):** https://paysplit-pi.vercel.app
- **Live Backend API (Railway):** https://paysplit-production-1c233b71.up.railway.app
- **API Health Check:** https://paysplit-production-1c233b71.up.railway.app/api/health
- **Demo Video (3–5 min):** _Add your walkthrough video link here before submission_

---

## Architecture & Approach Overview

PaySplit separates financial state integrity, third-party provider integrations, and presentation cleanly across two standalone apps:

1. **Frontend SPA ([`frontend-web/`](frontend-web/package.json)):**
   - Centralizes HTTP calls, auth headers, and session expiry handling in [`frontend-web/src/lib/apiClient.js`](frontend-web/src/lib/apiClient.js) and domain services (`authService.js`, `onboardingService.js`, `dashboardService.js`, `destinationsService.js`, `splitRulesService.js`, `transactionsService.js`, `paymentsService.js`, `profileService.js`, `adminService.js`).
   - Guards routes with `ProtectedRoute` for customers and `AdminRoute` for administrators.
   - Maintains one persistent authenticated SSE stream per dashboard shell via [`realtimeClient.js`](frontend-web/src/lib/realtimeClient.js) and [`useRealtimeUpdates.js`](frontend-web/src/hooks/useRealtimeUpdates.js) (with exponential backoff and `visibilitychange`/`online` focus sync) so balances, KYC statuses, split executions, charts, and admin metrics revalidate silently in place without full-page spinner flashes or modal resets.
   - Standardizes all user and admin tables on a single reusable [`DataTable`](frontend-web/src/components/DataTable.jsx) primitive (`TableCategoryPill`, `TableStatusPill`, `TablePagination`) alongside interactive analytics charts ([`DashboardCharts.jsx`](frontend-web/src/components/dashboard/DashboardCharts.jsx)) supporting `7D`/`30D`/`3M`/`6M`/`1Y` timeframes, **Cash Flow** vs **Allocation** modes, and responsive mobile cards (`360px`+ viewports).

2. **Backend REST & SSE API ([`backend-web/`](backend-web/requirements.txt)):**
   - **Modular Routers:** Separated by domain (`auth`, `onboarding`, `dashboard`, `destinations`, `split_rules`, `transactions`, `payments`, `profile`, `admin`, `events`, `webhooks`).
   - **Real-Time Event Stream ([`realtime_service.py`](backend-web/app/services/realtime_service.py), [`events.py`](backend-web/app/routers/events.py)):** Thread-safe `asyncio.Queue` pub/sub broker (`RealtimeBroker`) keyed by `user_id` plus an admin channel, powering `GET /api/events/stream` (`text/event-stream`, reverse-proxy headers including `X-Accel-Buffering: no`, `22s` `: ping` heartbeats, and automatic queue cleanup on disconnect) with post-commit events (`payment.received`, `split.executed`, `salary.paid`, `kyc.updated`, `data.changed`).
   - **Cash Flow & Allocation Analytics ([`dashboard.py`](backend-web/app/routers/dashboard.py)):** Aggregates continuous time-bucketed split flows (`7d`, `30d`, `3m`, `6m`, `12m`), period-over-period percentage deltas, and live rule-by-rule salary allocation breakdowns.
   - **Double-Entry Ledger & Idempotency:** Every salary inflow, split allocation, wallet-to-salary move, transfer fee, and transfer failure/reversal writes balanced `debit`/`credit` entries to `ledger_entries` inside SQLite `BEGIN IMMEDIATE` transactions alongside `idempotency_records`.
   - **Priority-Ordered Split Engine ([`split_service.py`](backend-web/app/services/split_service.py)):** Evaluates active rules from Priority `1` (highest) to `10` (lowest), computing percentage allocations against the original qualifying salary deposit, respecting `platform_settings` (`min_salary_payin_ngn`, `max_salary_payin_ngn`, `transfer_fee_ngn`, `require_kyc_for_splits`), and preventing partial-rule over-allocation.
   - **External Rails & Pluggable Providers:**
     - **Bank Resolution & Payouts ([`bank_service.py`](backend-web/app/services/bank_service.py), [`paystack_service.py`](backend-web/app/services/paystack_service.py)):** Cached Paystack bank list & live 10-digit NUBAN account name verification, configurable `shared` Checkout vs `dedicated` per-user Virtual Accounts (`PAYSTACK_DVA_MODE`), automated Paystack Transfers (`PAYSTACK_TRANSFERS_ENABLED`), and HMAC SHA-512 signed webhook processing ([`webhooks.py`](backend-web/app/routers/webhooks.py)).
     - **KYC & Live Face Verification ([`kyc_service.py`](backend-web/app/services/kyc_service.py)):** Self-contained identity verification combining BVN/NIN OTP checks (Nigeria) or International Passport/Driver's License upload (for Admin compliance review) with browser real-time MediaPipe face detection (`@mediapipe/tasks-vision`) and server-side JPEG/PNG snapshot validation before KYC approval.
     - **Transactional Emails ([`email_service.py`](backend-web/app/services/email_service.py)):** Uses Brevo's HTTPS v3 API (`/v3/smtp/email`) with per-event user preferences, deduplication keys, and masked account numbers.
   - **RBAC & Auditability ([`admin.py`](backend-web/app/routers/admin.py)):** Verifies admin roles against SQLite on every `/api/admin/*` request (`require_admin`), logs state-changing admin actions into `admin_audit_logs`, and supports admin KYC review (`approved`, `rejected`, `action_required`, `reverification_required`), test salary pay-ins, and provider payout reconciliation/retries.

---

## Repository Structure

```text
PaySplit/
├── backend-web/
│   ├── app/
│   │   ├── main.py              # FastAPI entrypoint, CORS, startup checks, health endpoint
│   │   ├── config.py            # Environment loading & production configuration validation
│   │   ├── database.py          # SQLite schema, WAL setup, indexes, migrations, admin seeding
│   │   ├── security.py          # JWT, bcrypt hashing, auth & KYC/admin dependency guards
│   │   ├── schemas.py           # Pydantic request validation models
│   │   ├── helpers.py           # Serializers, OTP helpers, date/payday & split math
│   │   ├── routers/             # auth, onboarding, dashboard, destinations, split_rules,
│   │   │                        # transactions, payments, profile, admin, events, webhooks
│   │   └── services/            # paystack_service, bank_service, kyc_service, email_service,
│   │                            # split_service, ledger_service, pdf_service, realtime_service
│   ├── tests/                   # End-to-end mocked unittest suites (API, Admin, Email, SSE)
│   ├── .env.example             # Backend environment variable template
│   ├── requirements.txt         # Python dependencies
│   ├── Procfile                 # Uvicorn start command
│   └── railway.json             # Railway deployment & /api/health config
├── frontend-web/
│   ├── src/
│   │   ├── pages/               # landing-page, dashboard/*, admin/*
│   │   ├── components/          # DataTable, Modal, drawers, DashboardCharts, onboarding, admin
│   │   ├── hooks/               # useBankAccountLookup, useFaceDetectionCamera, useRealtimeUpdates
│   │   ├── services/            # Centralized API wrappers per domain
│   │   ├── context/             # AuthContext session management
│   │   └── lib/                 # apiClient.js, realtimeClient.js
│   ├── .env.example             # Frontend environment template
│   ├── package.json             # Frontend scripts & dependencies
│   ├── vite.config.js           # Vite dev server & /api proxy
│   └── vercel.json              # Vercel SPA rewrite configuration
└── README.md
```

---

## Setup & How to Run Locally

### Prerequisites
- **Python 3.11+** (with `pip`)
- **Node.js 20+** and **npm**

### 1. Start the Backend API (`backend-web`)

```bash
cd backend-web
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Edit `backend-web/.env` as needed:
- Keep `PAYSPLIT_ENV=development` for local testing (`devOtp` codes appear only in dev responses/logs; emails skip sending cleanly when `BREVO_API_KEY` is blank).
- Optionally add `PAYSTACK_SECRET_KEY` or `BREVO_API_KEY` to test live external integrations locally.
- Default dev Super Admin credentials (`admin@paysplit.local` / `AdminPass123!`, or set `PAYSPLIT_ADMIN_EMAIL` / `PAYSPLIT_ADMIN_PASSWORD` in `.env`) are seeded on startup and can sign in at `/admin/login`.

Run the FastAPI server:

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Verify health at `http://localhost:8000/api/health`.

### 2. Start the Frontend Web App (`frontend-web`)

In a second terminal:

```bash
cd frontend-web
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:5173` in your browser (`vite.config.js` proxies `/api` requests to `http://localhost:8000` alongside `VITE_API_BASE_URL`).

---

## Running Tests & Quality Checks

Run the full frontend linter, production Vite build, and backend `unittest` integration suite from the repository root:

```bash
npm --prefix frontend-web run lint
npm --prefix frontend-web run build
PYTHONPATH=backend-web python3 -m unittest discover -s backend-web/tests -v
```

Backend tests run against isolated temporary SQLite databases with mocked external HTTPS provider calls (`urllib.request.urlopen`), so no live provider credentials or quotas are consumed.

---

## Deployment Overview

### Backend (Railway)
- Deploy `backend-web/` using [`backend-web/railway.json`](backend-web/railway.json) and [`backend-web/Procfile`](backend-web/Procfile).
- Configure required Railway environment variables:
  - `PAYSPLIT_ENV=production`
  - `PAYSPLIT_SECRET_KEY` (unique 32+ character random secret)
  - `PAYSPLIT_CORS_ORIGINS=https://paysplit-pi.vercel.app`
  - `FRONTEND_URL=https://paysplit-pi.vercel.app`
  - `RAILWAY_VOLUME_MOUNT_PATH` (recommended mount path so SQLite persists across redeploys)
  - `BREVO_API_KEY`, `EMAIL_FROM`, `EMAIL_FROM_NAME`
  - `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `PAYSTACK_DVA_MODE` (`shared` or `dedicated`), `PAYSTACK_TRANSFERS_ENABLED` (`true` or `false`)
  - `KYC_PROVIDER=local`, `KYC_REQUIRE_LIVENESS_IMAGE=true`
  - `PAYSPLIT_ADMIN_EMAIL` & `PAYSPLIT_ADMIN_PASSWORD` (for production Super Admin seeding)

### Frontend (Vercel)
- Deploy `frontend-web/` with `VITE_API_BASE_URL` pointing to the Railway HTTPS domain (`https://paysplit-production-1c233b71.up.railway.app`).
- [`frontend-web/vercel.json`](frontend-web/vercel.json) rewrites all client routes to `/index.html` for seamless SPA routing.

---

## Tool-Choice Writeup

This section documents the tools, sandboxes, platforms, languages, and frameworks used to build, integrate, and verify PaySplit, along with the rationale for each choice.

### 1. Sandboxes & Development/Verification Tools

- **Sandboxed Command Execution (Linux Workspace):**
  - All builds, linters, and automated test suites run inside the workspace's isolated Linux terminal sandbox rooted at the repository.
  - **Why:** Prevents unintended side effects outside the project directory, blocks live outbound network calls during automated tests, and guarantees reproducible checks (`npm --prefix frontend-web run lint`, `npm --prefix frontend-web run build`, `python3 -m unittest`).
- **Isolated Test Harness (`unittest` + `uvicorn` + `tempfile.TemporaryDirectory` + `unittest.mock`):**
  - Backend integration suites ([`backend-web/tests/test_api.py`](backend-web/tests/test_api.py), [`backend-web/tests/test_admin_api.py`](backend-web/tests/test_admin_api.py), [`backend-web/tests/test_email_service.py`](backend-web/tests/test_email_service.py), and [`backend-web/tests/test_realtime.py`](backend-web/tests/test_realtime.py)) boot an ephemeral `uvicorn` HTTP server backed by temporary SQLite files and mocked HTTPS provider calls (`urllib.request.urlopen`).
  - **Why:** Verifies real FastAPI routing, Pydantic validation, JWT/RBAC enforcement, double-entry SQLite atomicity, live SSE event streaming, and HMAC webhook verification end-to-end without mutating development data or hitting live Brevo or Paystack quotas.
- **Browser Face Detection (`@mediapipe/tasks-vision`):**
  - **Why:** Runs real-time single-face framing checks locally in the browser using self-hosted WASM + `blaze_face_short_range.tflite` assets (`frontend-web/public/mediapipe/`), eliminating external KYC provider dependencies and runtime CDN latency.

### 2. Languages

- **JavaScript (ES Modules + JSX):** Used across `frontend-web`.
  - **Why:** Enables rapid UI iteration across the landing page, multi-step onboarding/KYC flows, responsive user dashboards, and admin inspection drawers without extra type compilation overhead.
- **Python 3:** Used across `backend-web`.
  - **Why:** Well suited for building clean REST APIs, Pydantic request schemas, double-entry accounting logic, HMAC cryptographic webhook checks, and HTTPS integrations with financial and KYC providers.
- **SQL (SQLite dialect):** Used in [`backend-web/app/database.py`](backend-web/app/database.py) and router/service queries.
  - **Why:** Explicit schema constraints, indexes, and transactional locking (`BEGIN IMMEDIATE`) provide strict control over financial balances, split execution ordering, and idempotency records.

### 3. Frameworks & Libraries

#### Frontend (`frontend-web`) — [`frontend-web/package.json`](frontend-web/package.json)

- **React (`^19.3.1`) & React DOM (`^19.3.1`):**
  - **Why:** Component architecture cleanly separates reusable UI primitives (`DataTable`, `Modal`, `BankAccountVerifier`, `DashboardCharts`, `SplitRuleDetailDrawer`, `TransactionDetailsDrawer`) from API service clients (`frontend-web/src/services/*`), SSE hooks (`useRealtimeUpdates`), and shared `AuthContext` state.
- **React Router (`^8.5.3`):**
  - **Why:** Handles client-side navigation across public landing routes, protected user `/dashboard/*` views, and RBAC-guarded `/admin/*` views.
- **Tailwind CSS (`^4.3.5`) & `@tailwindcss/vite` (`^4.3.5`):**
  - **Why:** Utility-first styling supports faithful UI replication across desktop and mobile viewports (`360px`+) with consistent spacing, colors, and minimal CSS duplication.
- **Vite (`^8.4.0`) & `@vitejs/plugin-react` (`^6.3.0`):**
  - **Why:** Fast local HMR, optimized production builds, and a built-in `/api` dev proxy (`http://localhost:8000`) configured in [`frontend-web/vite.config.js`](frontend-web/vite.config.js).
- **ESLint (`^10.15.0`) + `eslint-plugin-react-hooks` + `eslint-plugin-react-refresh`:**
  - **Why:** Catches hook dependency issues, undefined variables, and dead code prior to production bundling.

#### Backend (`backend-web`) — [`backend-web/requirements.txt`](backend-web/requirements.txt)

- **FastAPI (`>=0.115.0`) & Uvicorn (`>=0.30.0`):**
  - **Why:** Structures endpoints into modular feature routers (`auth`, `onboarding`, `dashboard`, `destinations`, `split_rules`, `transactions`, `payments`, `profile`, `admin`, `events`, `webhooks`), centralizes dependency guards (`get_current_user`, `require_admin`, `require_financial_eligibility`), streams Server-Sent Events (`StreamingResponse`), and supports reverse-proxy headers (`--proxy-headers`) in production.
- **Pydantic (`>=2.8.0`):**
  - **Why:** Enforces strict input validation (positive monetary amounts, 10-digit NUBAN formats, literal status enums, and password strength rules) at API boundaries ([`backend-web/app/schemas.py`](backend-web/app/schemas.py)).
- **PyJWT (`>=2.9.0`) & `bcrypt` (`>=4.2.0`):**
  - **Why:** Provides stateless JWT signing/verification alongside salted password hashing, with production startup secret validation via `validate_startup_config` ([`backend-web/app/config.py`](backend-web/app/config.py)).
- **`python-multipart` (`>=0.0.9`):**
  - **Why:** Parses `multipart/form-data` uploads for international KYC identity documents and profile photos.
- **Python Standard Library (`sqlite3`, `urllib.request`, `hmac`, `hashlib`, `base64`):**
  - **Why:** Keeps runtime dependencies minimal:
    - `sqlite3` (with `WAL` mode, `foreign_keys = ON`, and `BEGIN IMMEDIATE`) ensures atomic balance updates and balanced journal entries.
    - `urllib.request` with explicit timeouts performs HTTPS API requests to Brevo and Paystack.
    - `hmac` + `hashlib` verify Paystack `x-paystack-signature` SHA-512 webhooks on raw payloads.
    - [`backend-web/app/services/pdf_service.py`](backend-web/app/services/pdf_service.py) generates downloadable transaction receipts and statements in pure Python with zero heavy native PDF dependencies.

### 4. Platforms, Hosting & External Providers

- **Frontend Hosting — Vercel ([`frontend-web/vercel.json`](frontend-web/vercel.json)):**
  - **Why:** Global static CDN hosting for Vite builds, configured with SPA catch-all rewrites (`/(.*) -> /index.html`) so direct refreshes on nested dashboard or admin routes never `404`.
- **Backend Hosting — Railway ([`backend-web/railway.json`](backend-web/railway.json), [`backend-web/Procfile`](backend-web/Procfile)):**
  - **Why:** Managed Python container hosting binding Uvicorn to `0.0.0.0:${PORT:-8000}`, monitoring `/api/health`, and supporting persistent storage via `RAILWAY_VOLUME_MOUNT_PATH`.
- **Database — SQLite (`paysplit.db`):**
  - **Why:** Selected for lightweight zero-config local development and single-volume Railway persistence, backed by double-entry `ledger_entries`, `idempotency_records`, and idempotent startup migrations in [`backend-web/app/database.py`](backend-web/app/database.py).
- **Transactional Email — Brevo HTTP v3 API ([`backend-web/app/services/email_service.py`](backend-web/app/services/email_service.py)):**
  - **Why:** Cloud hosts like Railway commonly block or timeout raw outbound SMTP ports (`25`, `465`, `587`). Brevo's HTTPS `/v3/smtp/email` API provides reliable production email delivery with explicit timeout/error logging and dev-mode OTP fallback.
- **Payments, Bank Verification & Payout Rails — Paystack ([`backend-web/app/services/paystack_service.py`](backend-web/app/services/paystack_service.py), [`backend-web/app/services/bank_service.py`](backend-web/app/services/bank_service.py)):**
  - **Why:** Unified Nigerian banking integration covering bank directory caching (`/bank`), live NUBAN resolution (`/bank/resolve`), checkout payments (`/transaction/initialize`, `/transaction/verify`), per-user Dedicated Virtual Accounts (`/customer`, `/dedicated_account` via `PAYSTACK_DVA_MODE`), automated beneficiary payouts (`/transferrecipient`, `/transfer` via `PAYSTACK_TRANSFERS_ENABLED`), and signed webhooks ([`backend-web/app/routers/webhooks.py`](backend-web/app/routers/webhooks.py)).
- **Live Camera Face Verification — MediaPipe Tasks Vision ([`useFaceDetectionCamera.js`](frontend-web/src/hooks/useFaceDetectionCamera.js), [`kyc_service.py`](backend-web/app/services/kyc_service.py)):**
  - **Why:** Replaces third-party KYC popups with a self-contained front-camera capture flow that enforces single centered face detection in real time before unlocking snapshot capture, followed by strict backend JPEG/PNG validation (`<= 3 MB`) and immediate KYC approval (`kyc_documents` audit storage).
