# PaySplit

PaySplit is a full-stack salary-partitioning and automated disbursement web application (`frontend-web` + `backend-web`). Users verify their identity (via Nigerian BVN/NIN + OTP and self-contained live camera face detection powered by MediaPipe, or international ID upload for Admin compliance review), receive salary deposits through Paystack Checkout or Dedicated Virtual Accounts, and configure priority-ordered fixed or percentage split rules to automatically allocate incoming pay across purpose-based Wallets and verified Nigerian bank Beneficiaries.

---

## Live Deployment & Demo

- **Live Frontend (Vercel):** https://paysplit-pi.vercel.app
- **Live Backend API (Railway):** https://paysplit-production-1c233b71.up.railway.app
- **API Health Check:** https://paysplit-production-1c233b71.up.railway.app/api/health
- **Tool-Choice Writeup:** See [`TOOL_CHOICES.md`](TOOL_CHOICES.md)
- **Demo Video (3–5 min):** _Add your walkthrough video link here before submission_

---

## Overview of Approach

PaySplit separates financial state integrity, third-party payment/email providers, and UI presentation across two standalone applications organized around **Separation of Concerns (SoC)** and **DRY** modules:

1. **Decoupled Full-Stack Stack:**
   - **Frontend (`frontend-web/`):** **React 19 + JavaScript (ES Modules + JSX) + Vite 8 + Tailwind CSS v4**, deployed as a static SPA on **Vercel** ([`vercel.json`](frontend-web/vercel.json)).
   - **Backend (`backend-web/`):** **Python 3.11+ + FastAPI + Uvicorn + SQLite (`paysplit.db`)**, hosted on **Railway** ([`railway.json`](backend-web/railway.json), [`Procfile`](backend-web/Procfile)) with automatic schema initialization and idempotent migrations on startup (`init_db()` in [`database.py`](backend-web/app/database.py)).

2. **Core Technical Choices:**
   - **Payments & Split Engine ([`paystack_service.py`](backend-web/app/services/paystack_service.py), [`bank_service.py`](backend-web/app/services/bank_service.py), [`split_service.py`](backend-web/app/services/split_service.py), [`ledger_service.py`](backend-web/app/services/ledger_service.py)):**
     - Supports `shared` Paystack Checkout (attributing test deposits back to each user via `metadata.user_id` and customer email fallback) as well as optional `dedicated` per-user Paystack DVAs (`PAYSTACK_DVA_MODE`).
     - Resolves Nigerian bank accounts against cached Paystack bank directories (`/api/banks`, `/api/banks/resolve`, `/api/banks/verify`).
     - Verifies Paystack webhooks via HMAC SHA-512 (`x-paystack-signature` on raw request bytes) with idempotent `charge.success` handling that credits deposits once and runs priority-ordered split rules inside atomic `BEGIN IMMEDIATE` double-entry SQLite transactions.
   - **Identity & Access ([`kyc_service.py`](backend-web/app/services/kyc_service.py), [`email_service.py`](backend-web/app/services/email_service.py), [`email_layout.py`](backend-web/app/templates/email_layout.py), [`security.py`](backend-web/app/security.py)):**
     - Transactional emails (registration OTP, password reset, deposit & split receipts, salary payout notices, KYC updates, and support replies) are rendered through a shared branded HTML + plain-text email layout sent via Brevo's HTTP v3 API under sender name **`PaySplit`**.
     - Self-contained KYC combines country-aware ID steps with real-time browser single-face validation (`@mediapipe/tasks-vision`) and server-side JPEG/PNG validation before KYC verification succeeds.
     - Route-level and database-backed RBAC (`get_current_user`, `require_financial_eligibility`, and `require_admin` querying SQLite on every `/api/admin/*` request).
   - **Real-Time UX & Reporting ([`realtime_service.py`](backend-web/app/services/realtime_service.py), [`useRealtimeUpdates.js`](frontend-web/src/hooks/useRealtimeUpdates.js), [`DataTable.jsx`](frontend-web/src/components/DataTable.jsx), [`CurrencyInput.jsx`](frontend-web/src/components/CurrencyInput.jsx), [`pdf_service.py`](backend-web/app/services/pdf_service.py)):**
     - Authenticated Server-Sent Events (`GET /api/events/stream`) push `payment.received`, `split.executed`, `salary.paid`, `kyc.updated`, `support.created`, and `data.changed` events with automatic reconnect and focus sync so dashboards update live without page reloads.
     - Unified `DataTable` + `usePagination` enforces 10 rows per page across user and admin tables with consistent desktop tabular rendering and contained horizontal scroll on mobile (`360px`+).
     - Reusable `CurrencyInput` (`utils/currency.js`) formats monetary fields with thousand-separator commas while submitting clean numeric values (`parseMoneyInput`) to APIs.
     - Pure-Python A4 vector PDF-1.4 generation powers downloadable Salary & Split Statements, Payment Receipts, and Admin Payroll Disbursement Reports.
   - **Admin Oversight ([`admin.py`](backend-web/app/routers/admin.py), [`support_service.py`](backend-web/app/services/support_service.py), [`activity_service.py`](backend-web/app/services/activity_service.py), [`notifications_service.py`](backend-web/app/services/notifications_service.py)):**
     - Live KPI metrics, employee salary payout execution with itemized confirmation modals, KYC compliance inspection, Support Requests queue + resolution responses, persistent admin signup notifications, per-user activity logs, and append-only `admin_audit_logs`.

---

## Repository Structure

```text
PaySplit/
├── backend-web/
│   ├── app/
│   │   ├── main.py              # FastAPI app, lifespan init_db(), CORS, /api/health, router mounting
│   │   ├── config.py            # Environment variable parsing & production startup validation
│   │   ├── database.py          # SQLite schema, WAL setup, indexes, migrations, admin seeding
│   │   ├── security.py          # JWT, bcrypt hashing, auth, KYC & require_admin dependencies
│   │   ├── schemas.py           # Pydantic v2 request validation models
│   │   ├── helpers.py           # Serializers, OTP helpers, payday calculations & split math
│   │   ├── routers/             # auth, onboarding, dashboard, destinations, split_rules,
│   │   │                        # transactions, payments, profile, notifications, support,
│   │   │                        # admin, events, webhooks
│   │   ├── services/            # paystack_service, bank_service, kyc_service, email_service,
│   │   │                        # split_service, ledger_service, pdf_service, realtime_service,
│   │   │                        # notifications_service, support_service, activity_service
│   │   └── templates/           # email_layout.py (unified Brevo HTML + text email renderer)
│   ├── tests/                   # End-to-end unittest suites (API, Admin, Pagination, PDF, Email, SSE)
│   ├── .env.example             # Backend environment variable template
│   ├── requirements.txt         # Python dependencies
│   ├── Procfile                 # Production Uvicorn start command
│   └── railway.json             # Railway deployment & /api/health config
├── frontend-web/
│   ├── public/mediapipe/        # Self-hosted MediaPipe WASM & BlazeFace model assets
│   ├── src/
│   │   ├── pages/               # landing-page/*, dashboard/*, admin/*
│   │   ├── components/          # DataTable, CurrencyInput, Modal, Navigation, DashboardCharts,
│   │   │                        # admin/*, auth/*, dashboard/*
│   │   ├── hooks/               # useBankAccountLookup, useFaceDetectionCamera, useNotifications,
│   │   │                        # usePagination, useRealtimeUpdates
│   │   ├── services/            # adminService, authService, dashboardService, destinationsService,
│   │   │                        # notificationsService, onboardingService, paymentsService,
│   │   │                        # profileService, splitRulesService, transactionsService
│   │   ├── utils/               # currency.js (formatMoneyInput, parseMoneyInput)
│   │   ├── context/             # AuthContext session & route state
│   │   └── lib/                 # apiClient.js, realtimeClient.js
│   ├── .env.example             # Frontend environment variable template
│   ├── .env.production          # Production API URL used by Vercel Vite builds
│   ├── eslint.config.js         # ESLint configuration
│   ├── package.json             # Frontend scripts & dependencies
│   ├── vite.config.js           # Vite dev server & /api proxy configuration
│   └── vercel.json              # Vercel SPA catch-all rewrite configuration
└── README.md
```

---

## Prerequisites & Setup

### Prerequisites

- **Python 3.11+** (with `pip` and `venv`)
- **Node.js 20+** and **npm**
- **Git**

> **Database Note:** PaySplit uses embedded **SQLite** (`paysplit.db`) with `WAL` mode enabled, so no separate database server installation is required locally. All tables, indexes, and schema migrations run automatically on FastAPI startup via `init_db()`.

### 1. Clone the Repository

```bash
git clone <your-repository-url>
cd PaySplit
```

### 2. Backend Setup (`backend-web`)

```bash
cd backend-web
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Edit `backend-web/.env` as needed:
- Keep `PAYSPLIT_ENV=development` for local testing (`devOtp` verification codes are returned in dev responses/logs, and Brevo skips outbound calls gracefully if `BREVO_API_KEY` is blank).
- Optionally add `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, and `BREVO_API_KEY` to test live bank resolution, Paystack Checkout, webhooks, and Brevo emails locally.
- In development, a default Super Admin (`admin@paysplit.local` / `AdminPass123!`, configurable via `PAYSPLIT_ADMIN_EMAIL` / `PAYSPLIT_ADMIN_PASSWORD`) is seeded on first startup and signs in at `/admin/login`.

### 3. Frontend Setup (`frontend-web`)

```bash
cd frontend-web
npm install
cp .env.example .env
```

Ensure `frontend-web/.env` points to your local backend:

```dotenv
VITE_API_BASE_URL=http://localhost:8000
```

### 4. Environment Variables

#### Backend (`backend-web/.env`)

Grounded in [`backend-web/app/config.py`](backend-web/app/config.py) and [`backend-web/.env.example`](backend-web/.env.example):

| Variable | Default (`config.py`) | Example Value | Purpose |
| --- | --- | --- | --- |
| `PAYSPLIT_ENV` | `development` (or `RAILWAY_ENVIRONMENT_NAME`) | `production` | Controls dev fallbacks, Swagger docs visibility, and strict startup checks |
| `PAYSPLIT_SECRET_KEY` | Dev-only fallback string | `your-32-plus-char-random-secret` | JWT signing key (must be >= 32 unique chars outside dev) |
| `PAYSPLIT_TOKEN_EXPIRE_MINUTES` | `1440` | `1440` | JWT access token lifetime in minutes |
| `DATABASE_URL` | `sqlite:///./paysplit.db` (or `sqlite:///<RAILWAY_VOLUME_MOUNT_PATH>/paysplit.db`) | `sqlite:////data/paysplit.db` | SQLite connection URL (`sqlite:///`, `sqlite+aiosqlite:///`, or `:memory:`) |
| `PAYSPLIT_DB_PATH` | `backend-web/paysplit.db` (or `<RAILWAY_VOLUME_MOUNT_PATH>/paysplit.db`) | `/data/paysplit.db` | Fallback explicit SQLite file path when `DATABASE_URL` is unset |
| `RAILWAY_VOLUME_MOUNT_PATH` | Unset | `/data` | Railway persistent volume directory for `paysplit.db` |
| `PAYSPLIT_DISABLE_DOTENV` | Unset | `1` | Set to `1` to skip reading `backend-web/.env` (useful in CI/tests) |
| `PAYSPLIT_CORS_ORIGINS` | Dev localhost origins / `https://paysplit-pi.vercel.app` in prod | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed CORS origins (`*` is rejected) |
| `PAYSPLIT_CORS_ORIGIN_REGEX` | Unset (`""`) | _(leave empty in strict prod)_ | Optional regex for preview deployment origins |
| `FRONTEND_URL` | `http://localhost:5173` (dev) / `https://paysplit-pi.vercel.app` (prod) | `https://paysplit-pi.vercel.app` | Base URL used inside transactional email links |
| `BREVO_API_KEY` | `""` | `xkeysib-your-brevo-api-key` | Brevo v3 HTTP API key for transactional emails |
| `BREVO_API_URL` | `https://api.brevo.com/v3/smtp/email` | `https://api.brevo.com/v3/smtp/email` | Brevo SMTP HTTP endpoint |
| `EMAIL_FROM` | `""` (`noreply@yourdomain.com` in `.env.example`) | `noreply@yourdomain.com` | Brevo-verified sender email address |
| `EMAIL_FROM_NAME` | `PaySplit` | `PaySplit` | Display sender name on outbound emails |
| `BANK_PROVIDER` | `paystack` | `paystack` | Bank verification & payment rail provider identifier |
| `PAYSTACK_SECRET_KEY` | `""` | `sk_test_your_secret_key` | Paystack secret key for bank resolve, checkout, transfers, and webhooks |
| `PAYSTACK_PUBLIC_KEY` | `""` | `pk_test_your_public_key` | Paystack public key |
| `PAYSTACK_API_URL` | `https://api.paystack.co` | `https://api.paystack.co` | Paystack API base URL |
| `PAYSTACK_DVA_MODE` | `shared` | `shared` | `shared` (test checkout + optional shared display account) or `dedicated` (per-user DVA) |
| `PAYSTACK_DVA_PREFERRED_BANK` | `titan-paystack` | `titan-paystack` | Preferred bank slug when `PAYSTACK_DVA_MODE=dedicated` |
| `PAYSTACK_TRANSFERS_ENABLED` | `false` | `false` | Set `true` to initiate real Paystack `/transfer` payouts for beneficiary splits |
| `PAYSTACK_SHARED_BANK_NAME` | `""` | `Paystack-Titan` | Optional shared receiving bank name displayed in `shared` mode |
| `PAYSTACK_SHARED_ACCOUNT_NUMBER` | `""` | `0000000000` | Optional shared receiving NUBAN displayed in `shared` mode |
| `PAYSTACK_SHARED_ACCOUNT_NAME` | `""` | `PaySplit Shared Test` | Optional shared receiving account name displayed in `shared` mode |
| `KYC_PROVIDER` | `local` | `local` | Identity verification pipeline mode |
| `KYC_REQUIRE_LIVENESS_IMAGE` | `true` | `true` | Requires live camera JPEG/PNG face snapshot before KYC approval |
| `ENABLE_DOCS` | `true` | `true` | Enables `/docs`, `/redoc`, and `/openapi.json` regardless of `PAYSPLIT_ENV` |
| `PAYSPLIT_ADMIN_EMAIL` | `admin@paysplit.local` (dev) / `""` (prod) | `admin@yourdomain.com` | Initial Super Admin email seeded on startup if configured |
| `PAYSPLIT_ADMIN_PASSWORD` | `AdminPass123!` (dev) / `""` (prod) | `strong-admin-password` | Initial Super Admin password seeded on startup |
| `PAYSPLIT_ADMIN_FIRST_NAME` | `Marcus` | `Marcus` | First name for the seeded Super Admin user |
| `PAYSPLIT_ADMIN_LAST_NAME` | `Vance` | `Vance` | Last name for the seeded Super Admin user |

#### Frontend (`frontend-web/.env`)

| Variable | Default / Example Value | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `http://localhost:8000` | Base URL for API & SSE requests in [`apiClient.js`](frontend-web/src/lib/apiClient.js) and [`realtimeClient.js`](frontend-web/src/lib/realtimeClient.js) |

---

## How to Run

### Local Development

1. **Start the Backend API** (from `backend-web/` with `.venv` activated):

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

- **Health Check:** `http://localhost:8000/api/health`
- **Swagger UI (`docs_url`):** `http://localhost:8000/docs` (controlled by `ENABLE_DOCS`, defaulting to `true`)

2. **Start the Frontend Dev Server** (in a second terminal, from `frontend-web/`):

```bash
npm run dev
```

- **App URL:** `http://localhost:5173` (`vite.config.js` also proxies `/api` requests to `http://localhost:8000`)

### Testing Paystack Webhooks Locally

Paystack signs webhook requests with `x-paystack-signature` (HMAC SHA-512 over the raw body using `PAYSTACK_SECRET_KEY`) and routes are mounted at both `/api/webhooks/paystack` and `/webhooks/paystack`.

1. Expose your local backend port `8000` using a tunnel such as `ngrok` or `cloudflared`:

```bash
ngrok http 8000
# or:
cloudflared tunnel --url http://localhost:8000
```

2. In your Paystack Dashboard (Test Mode -> **Settings -> API Keys & Webhooks**), set the Webhook URL to:

```text
https://<your-tunnel-domain>/api/webhooks/paystack
```

3. From the Dashboard Home screen, initiate a **Fund / Test Salary Deposit** (`POST /api/payments/initialize`). Once payment completes, Paystack delivers `charge.success` to your tunnel, and the frontend callback also calls `GET /api/payments/verify/{reference}` as an idempotent fallback to update balances, split executions, and notifications in real time.

### Running Tests & Quality Checks

Run the frontend linter, production Vite build, and backend `unittest` integration suite from the repository root:

```bash
npm --prefix frontend-web run lint
npm --prefix frontend-web run build
PYTHONPATH=backend-web python3 -m unittest discover -s backend-web/tests -v
```

Backend tests run against isolated temporary SQLite databases with mocked external HTTPS calls (`urllib.request.urlopen`), so no live Paystack or Brevo quotas are consumed.

### Production Build & Deployment

#### Backend (Railway)
- Deploy `backend-web/` using [`backend-web/railway.json`](backend-web/railway.json) and [`backend-web/Procfile`](backend-web/Procfile):
  - Start command: `uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1 --proxy-headers --forwarded-allow-ips='*'` (single worker prevents multi-process SQLite file lock contention on the mounted volume)
  - Healthcheck path: `/api/health`
- Attach a **Railway Volume** mounted at `/data` and configure persistence:
  - Set `DATABASE_URL=sqlite:////data/paysplit.db` (note the 4 slashes for absolute `/data/paysplit.db`; PaySplit auto-creates parent directories and enables SQLite WAL mode, `synchronous=NORMAL`, `busy_timeout=30000`, and `foreign_keys=ON` on startup)
- Set the remaining required Railway environment variables:
  - `PAYSPLIT_ENV=production`
  - `PAYSPLIT_SECRET_KEY` (unique 32+ character secret)
  - `PAYSPLIT_CORS_ORIGINS=https://paysplit-pi.vercel.app`
  - `FRONTEND_URL=https://paysplit-pi.vercel.app`
  - `BREVO_API_KEY`, `BREVO_API_URL`, `EMAIL_FROM`, `EMAIL_FROM_NAME=PaySplit`
  - `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `PAYSTACK_DVA_MODE` (`shared` or `dedicated`), `PAYSTACK_TRANSFERS_ENABLED` (`true` or `false`)
  - `KYC_PROVIDER=local`, `KYC_REQUIRE_LIVENESS_IMAGE=true`
  - `PAYSPLIT_ADMIN_EMAIL`, `PAYSPLIT_ADMIN_PASSWORD`, `PAYSPLIT_ADMIN_FIRST_NAME`, `PAYSPLIT_ADMIN_LAST_NAME`

#### Frontend (Vercel)
- Build locally to verify production assets:

```bash
cd frontend-web
npm run build
```

- On **Vercel**, deploy `frontend-web/` with `VITE_API_BASE_URL` set to your Railway HTTPS URL (also present in [`frontend-web/.env.production`](frontend-web/.env.production)). [`frontend-web/vercel.json`](frontend-web/vercel.json) rewrites all client routes to `/index.html`.

---

## Tool-Choice Writeup

For the full, detailed breakdown of languages, frameworks, specialized libraries, browser APIs, sandboxes, infrastructure, and selection rationale, see [`TOOL_CHOICES.md`](TOOL_CHOICES.md).

This section summarizes the tools, sandboxes, platforms, languages, and frameworks used to build, integrate, and verify PaySplit:

### 1. Sandboxes & Development/Verification Tools

- **Sandboxed Command Execution (Linux Workspace):**
  - All builds, linters, and automated test suites run inside the workspace's isolated Linux terminal sandbox rooted at the repository.
  - **Why:** Prevents unintended side effects outside the project directory, blocks live outbound network calls during automated tests, and guarantees reproducible checks (`npm --prefix frontend-web run lint`, `npm --prefix frontend-web run build`, `python3 -m unittest`).
- **Isolated Test Harness (`unittest` + `uvicorn` + `tempfile.TemporaryDirectory` + `unittest.mock`):**
  - Backend integration suites ([`backend-web/tests/test_api.py`](backend-web/tests/test_api.py), [`backend-web/tests/test_admin_api.py`](backend-web/tests/test_admin_api.py), [`backend-web/tests/test_email_service.py`](backend-web/tests/test_email_service.py), [`backend-web/tests/test_pagination.py`](backend-web/tests/test_pagination.py), [`backend-web/tests/test_pdf_exports.py`](backend-web/tests/test_pdf_exports.py), [`backend-web/tests/test_notifications.py`](backend-web/tests/test_notifications.py), [`backend-web/tests/test_support_activity_admin.py`](backend-web/tests/test_support_activity_admin.py), and [`backend-web/tests/test_realtime.py`](backend-web/tests/test_realtime.py)) boot an ephemeral `uvicorn` HTTP server backed by temporary SQLite files and mocked HTTPS provider calls (`urllib.request.urlopen`).
  - **Why:** Verifies real FastAPI routing, Pydantic validation, JWT/RBAC enforcement, double-entry SQLite atomicity, live SSE event streaming, pagination, PDF generation, and HMAC webhook verification end-to-end without mutating development data or hitting live Brevo or Paystack quotas.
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
  - **Why:** Component architecture cleanly separates reusable UI primitives (`DataTable`, `CurrencyInput`, `Modal`, `BankAccountVerifier`, `DashboardCharts`, `SplitRuleDetailDrawer`, `TransactionDetailsDrawer`) from API service clients (`frontend-web/src/services/*`), hooks (`usePagination`, `useNotifications`, `useRealtimeUpdates`), and shared `AuthContext` state.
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
  - **Why:** Structures endpoints into modular feature routers (`auth`, `onboarding`, `dashboard`, `destinations`, `split_rules`, `transactions`, `payments`, `profile`, `notifications`, `support`, `admin`, `events`, `webhooks`), centralizes dependency guards (`get_current_user`, `require_admin`, `require_financial_eligibility`), streams Server-Sent Events (`StreamingResponse`), and supports reverse-proxy headers (`--proxy-headers`) in production.
- **Pydantic (`>=2.8.0`):**
  - **Why:** Enforces strict input validation (positive monetary amounts, 10-digit NUBAN formats, literal status enums, and password strength rules) at API boundaries ([`backend-web/app/schemas.py`](backend-web/app/schemas.py)).
- **PyJWT (`>=2.9.0`) & `bcrypt` (`>=4.2.0`):**
  - **Why:** Provides stateless JWT signing/verification alongside salted password hashing, with production startup secret validation via `validate_startup_config` ([`backend-web/app/config.py`](backend-web/app/config.py)).
- **`python-multipart` (`>=0.0.9`) & `requests` (`>=2.32.0`):**
  - **Why:** Parses `multipart/form-data` uploads for international KYC identity documents and profile photos, and handles structured HTTP client requests.
- **Python Standard Library (`sqlite3`, `urllib.request`, `hmac`, `hashlib`, `base64`):**
  - **Why:** Keeps runtime dependencies minimal:
    - `sqlite3` (with `WAL` mode, `foreign_keys = ON`, and `BEGIN IMMEDIATE`) ensures atomic balance updates and balanced journal entries.
    - `urllib.request` with explicit timeouts performs HTTPS API requests to Brevo and Paystack.
    - `hmac` + `hashlib` verify Paystack `x-paystack-signature` SHA-512 webhooks on raw payloads.
    - [`backend-web/app/services/pdf_service.py`](backend-web/app/services/pdf_service.py) generates downloadable A4 vector PDF statements, receipts, and payroll reports in pure Python with zero heavy native PDF dependencies.

### 4. Platforms, Hosting & External Providers

- **Frontend Hosting — Vercel ([`frontend-web/vercel.json`](frontend-web/vercel.json)):**
  - **Why:** Global static CDN hosting for Vite builds, configured with SPA catch-all rewrites (`/(.*) -> /index.html`) so direct refreshes on nested dashboard or admin routes never `404`.
- **Backend Hosting — Railway ([`backend-web/railway.json`](backend-web/railway.json), [`backend-web/Procfile`](backend-web/Procfile)):**
  - **Why:** Managed Python container hosting binding Uvicorn to `0.0.0.0:${PORT:-8000}`, monitoring `/api/health`, and supporting persistent storage via `RAILWAY_VOLUME_MOUNT_PATH`.
- **Database — SQLite (`paysplit.db`):**
  - **Why:** Selected for lightweight zero-config local development and single-volume Railway persistence, backed by double-entry `ledger_entries`, `idempotency_records`, `user_activities`, `support_tickets`, `admin_audit_logs`, and idempotent startup migrations in [`backend-web/app/database.py`](backend-web/app/database.py).
- **Transactional Email — Brevo HTTP v3 API ([`backend-web/app/services/email_service.py`](backend-web/app/services/email_service.py), [`backend-web/app/templates/email_layout.py`](backend-web/app/templates/email_layout.py)):**
  - **Why:** Cloud hosts like Railway commonly block or timeout raw outbound SMTP ports (`25`, `465`, `587`). Brevo's HTTPS `/v3/smtp/email` API provides reliable production email delivery with unified branded HTML/text templates, sender identity (`EMAIL_FROM_NAME=PaySplit`), and dev-mode OTP fallback.
- **Payments, Bank Verification & Payout Rails — Paystack ([`backend-web/app/services/paystack_service.py`](backend-web/app/services/paystack_service.py), [`backend-web/app/services/bank_service.py`](backend-web/app/services/bank_service.py)):**
  - **Why:** Unified Nigerian banking integration covering bank directory caching (`/bank`), live NUBAN resolution (`/bank/resolve`), checkout payments (`/transaction/initialize`, `/transaction/verify`), per-user Dedicated Virtual Accounts (`/customer`, `/dedicated_account` via `PAYSTACK_DVA_MODE`), automated beneficiary payouts (`/transferrecipient`, `/transfer` via `PAYSTACK_TRANSFERS_ENABLED`), and signed webhooks ([`backend-web/app/routers/webhooks.py`](backend-web/app/routers/webhooks.py)).
- **Live Camera Face Verification — MediaPipe Tasks Vision ([`useFaceDetectionCamera.js`](frontend-web/src/hooks/useFaceDetectionCamera.js), [`kyc_service.py`](backend-web/app/services/kyc_service.py)):**
  - **Why:** Replaces third-party KYC popups with a self-contained front-camera capture flow that enforces single centered face detection in real time before unlocking snapshot capture, followed by strict backend JPEG/PNG validation (`<= 3 MB`) and immediate KYC approval (`kyc_documents` audit storage).
