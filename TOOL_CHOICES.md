# PaySplit Tool-Choice Writeup

This document details the languages, frameworks, libraries, third-party APIs, sandboxes, and hosting infrastructure used to build **PaySplit**, along with the engineering rationale behind each selection. Every choice recorded below reflects packages, configurations, and modules actively present in this repository.

---

## Overview & Selection Philosophy

PaySplit handles user money flows, automated salary partitioning, identity verification, and administrative compliance actions. Consequently, technology selections were guided by four pragmatic engineering principles:

1. **Financial Data Integrity First:** Every balance mutation, split allocation, wallet-to-salary move, and webhook credit executes inside atomic `BEGIN IMMEDIATE` SQLite transactions backed by double-entry `ledger_entries` and `idempotency_records`.
2. **Strict Separation of Concerns (SoC) & DRY Modularity:** Routing (`app/routers/*`), domain services (`app/services/*`), email layout templates (`app/templates/email_layout.py`), API wrappers (`frontend-web/src/services/*`), state hooks (`frontend-web/src/hooks/*`), and shared UI primitives (`DataTable`, `CurrencyInput`, `Modal`) remain cleanly decoupled without over-engineering.
3. **Real-Time UX Without Infrastructure Bloat:** Users and admins see live balance, transaction, KYC, support, and notification updates over a single lightweight Server-Sent Events (SSE) stream (`GET /api/events/stream`) rather than polling loops or external Redis/WebSocket brokers.
4. **Zero Unnecessary Dependencies:** Custom SVG coordinate charts (`DashboardCharts.jsx`) and pure-Python A4 vector PDF-1.4 generation (`pdf_service.py`) avoid heavy client/server bundle bloat and fragile native system dependencies.

---

## 1. Languages

- **Python 3 (`backend-web/`):**
  - **Role:** Powers the REST/SSE API, Pydantic boundary validation, double-entry accounting, priority-ordered split engine, Paystack webhook HMAC SHA-512 verification, Brevo email orchestration, and vector PDF rendering.
  - **Why Chosen:** Strong readability for complex financial and ledger invariants, fast iteration with FastAPI/Pydantic, rich standard library primitives (`sqlite3`, `urllib.request`, `hmac`, `hashlib`), and reliable container support on Railway.
- **JavaScript — ES Modules + JSX (`frontend-web/`):**
  - **Role:** Powers the entire client SPA—landing flows, multi-step onboarding & camera KYC, responsive user dashboard, split rule configuration, comma-formatted currency utilities (`utils/currency.js`), and the admin console. Note: the codebase uses JavaScript (with `@types/react` and `@types/react-dom` in `devDependencies` for editor IntelliSense) rather than TypeScript, avoiding an extra compilation layer while enforcing correctness via ESLint (`eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`) and clean domain boundaries.
  - **Why Chosen:** Enables fast component iteration, native ESM integration with Vite 8 and browser APIs (`MediaDevices.getUserMedia`, `ReadableStream` SSE parsing, `navigator.clipboard`), and small bundle sizes.
- **SQL (SQLite Dialect) & HTML5 / CSS3:**
  - **Role:** Relational constraints, partial unique indexes (e.g., one split rule per destination), transactional balance queries in [`database.py`](backend-web/app/database.py), responsive Tailwind utility CSS (`index.css`), and table-safe inline HTML/CSS transactional emails ([`email_layout.py`](backend-web/app/templates/email_layout.py)).
  - **Why Chosen:** Declarative SQL constraints protect financial invariants at the storage boundary, while email-client-safe HTML tables ensure consistent rendering across Gmail, Apple Mail, and Outlook.

---

## 2. Frameworks & Core Libraries

### Backend (`backend-web/requirements.txt`)

- **FastAPI (`>=0.115.0`) & Uvicorn (`>=0.30.0`):**
  - **Why Chosen:** Clean domain router modularization (`auth`, `onboarding`, `dashboard`, `destinations`, `split_rules`, `transactions`, `payments`, `profile`, `notifications`, `support`, `admin`, `events`, `webhooks`), automatic Swagger/OpenAPI docs at `/docs` during development (`docs_url="/docs" if is_dev_env() else None`), async SSE `StreamingResponse` support, composable dependency guards (`get_current_user`, `require_financial_eligibility`, `require_admin`), and `--proxy-headers` handling behind Railway's reverse proxy.
- **Pydantic (`>=2.8.0`):**
  - **Why Chosen:** Enforces strict request schemas at API edges ([`schemas.py`](backend-web/app/schemas.py))—validating positive deposit amounts, 10-digit NUBANs, literal split methods/statuses, pagination bounds, and password requirements before touching database transactions.
- **PyJWT (`>=2.9.0`) & `bcrypt` (`>=4.2.0`):**
  - **Why Chosen:** Stateless HS256 JWT authentication paired with salted bcrypt password hashing and strict production startup validation in [`config.py`](backend-web/app/config.py) (requiring a 32+ character `PAYSPLIT_SECRET_KEY` outside dev).
- **`python-multipart` (`>=0.0.9`) & `requests` (`>=2.32.0`):**
  - **Why Chosen:** `python-multipart` parses `multipart/form-data` uploads for KYC documents and profile photos, while `requests` and standard-library `urllib.request` handle outbound HTTPS calls cleanly.

### Database Layer (`backend-web/app/database.py`)

- **SQLite (`paysplit.db` via Python `sqlite3`):**
  - **Why Chosen:** PaySplit intentionally uses embedded SQLite with `WAL` journal mode, `foreign_keys = ON`, and `BEGIN IMMEDIATE` transaction locking instead of an external PostgreSQL server or ORM. This eliminates separate DB provisioning overhead locally and deploys cleanly on a single Railway persistent volume (`RAILWAY_VOLUME_MOUNT_PATH`), while still enforcing relational constraints (`UNIQUE`, partial unique indexes), `ledger_entries` double-entry integrity, `idempotency_records`, `user_activities`, `support_tickets`, and `admin_audit_logs` via idempotent startup migrations (`init_db()`).

### Frontend & Specialized Libraries (`frontend-web/package.json`)

- **React (`^19.3.1`), React DOM (`^19.3.1`) & React Router (`^8.5.3`):**
  - **Why Chosen:** Cleanly separates layout shells (`DashboardLayout`, `AdminLayout`), auth/RBAC route guards (`ProtectedRoute`, `AdminRoute`), and reusable UI primitives (`DataTable` with 10-row `usePagination`, `CurrencyInput` with `formatMoneyInput`/`parseMoneyInput`, `Modal`, `BankAccountVerifier`) from API service modules.
- **Vite (`^8.4.0`), `@vitejs/plugin-react` (`^6.3.0`) & Tailwind CSS (`^4.3.5`, `@tailwindcss/vite`):**
  - **Why Chosen:** Near-instant HMR, `/api` dev proxy (`vite.config.js`), optimized Rollup/Rolldown production chunks, and consistent utility-first responsive styling across desktop and `360px`–`430px` mobile viewports.
- **Live Camera Face Detection — `@mediapipe/tasks-vision` (`^1.4.0`):**
  - **Why Chosen:** Replaced third-party Didit KYC popups with a zero-per-check-cost, self-contained browser flow ([`useFaceDetectionCamera.js`](frontend-web/src/hooks/useFaceDetectionCamera.js)). Hosting `wasm/` and `blaze_face_short_range.tflite` locally under `frontend-web/public/mediapipe/` removes runtime CDN failures and ensures a single centered human face is verified before enabling JPEG/PNG capture and backend validation.
- **Interactive Data Visualization — Custom SVG React Components ([`DashboardCharts.jsx`](frontend-web/src/components/dashboard/DashboardCharts.jsx)):**
  - **Why Chosen:** Instead of adding heavyweight charting packages, PaySplit renders the **Salary Allocation & Split Cash Flow** capsule bar chart and allocation donut directly in SVG with responsive hover/tap tooltips, `7D`/`30D`/`3M`/`6M`/`1Y` buckets, legend toggles, and real-time SSE revalidation.
- **Vector PDF Exports — Pure-Python PDF-1.4 Engine ([`pdf_service.py`](backend-web/app/services/pdf_service.py)):**
  - **Why Chosen:** Generates multi-page A4 vector PDFs (Salary & Split Statements, Payment Receipts, Admin Payroll Disbursement Reports) directly with exact `xref` byte offsets, repeating headers, `tabular-nums` alignment, and running footers—avoiding blurry client DOM screenshots (`html2canvas`) and native OS dependencies (`WeasyPrint`/Chromium) in Railway containers.

---

## 3. Third-Party Tools & Browser APIs

- **Paystack API & Webhooks ([`paystack_service.py`](backend-web/app/services/paystack_service.py), [`bank_service.py`](backend-web/app/services/bank_service.py), [`webhooks.py`](backend-web/app/routers/webhooks.py)):**
  - **Why Chosen:** Covers Nigerian banking infrastructure end-to-end: cached bank directory (`/bank`), 10-digit NUBAN account resolution (`/bank/resolve`), Checkout initialization (`/transaction/initialize`) with `metadata: { user_id }`, verification fallback (`/transaction/verify/{reference}`), optional Dedicated Virtual Accounts (`PAYSTACK_DVA_MODE`), automated beneficiary transfers (`PAYSTACK_TRANSFERS_ENABLED`), and HMAC SHA-512 signed `charge.success` webhook delivery.
- **Brevo Transactional Email HTTP v3 API ([`email_service.py`](backend-web/app/services/email_service.py)):**
  - **Why Chosen:** Cloud hosts such as Railway frequently restrict raw outbound SMTP ports (`25`, `465`, `587`). Brevo's HTTPS `/v3/smtp/email` API provides reliable production email delivery under the `PaySplit` sender identity (`EMAIL_FROM_NAME=PaySplit`) using a unified base template (`email_layout.py`) with email deduplication keys and user notification preferences.
- **Native Browser APIs (`MediaDevices.getUserMedia` & Fetch-Based SSE):**
  - **Why Chosen:** `getUserMedia` streams front-facing camera video straight to an HTML `<video>` / `<canvas>` pipeline for real-time MediaPipe detection, while [`realtimeClient.js`](frontend-web/src/lib/realtimeClient.js) consumes authenticated `GET /api/events/stream` (`Authorization: Bearer ...` via `fetch` `ReadableStream`) without passing JWTs in query URLs or running a separate WebSocket broker.

---

## 4. Sandboxes & Testing Environments

- **Paystack Test Mode Sandbox (Single Shared Account + `metadata.user_id`):**
  - **Why Chosen:** During testing and staging (`PAYSTACK_DVA_MODE=shared`), provisioning per-user Dedicated Virtual Accounts requires live Paystack compliance activation and BVN customer identification. By routing Checkout payments through a single Paystack test merchant account tagged with `metadata.user_id` (plus `customer.email` fallback and `GET /api/payments/verify/{reference}`), any number of test users can fund salaries and trigger automated split execution immediately while keeping `PAYSTACK_DVA_MODE=dedicated` cleanly decoupled for production.
- **Local Development & Webhook Tunneling (`uvicorn`, Vite Proxy, `ngrok` / `cloudflared`):**
  - **Why Chosen:** Local FastAPI (`uvicorn app.main:app --reload`) + SQLite + Vite's `/api` proxy run offline with zero cloud setup (`devOtp` logged/returned only in `PAYSPLIT_ENV=development` and `bank_accounts_directory` providing seeded offline bank test fallback in dev). Exposing port `8000` with `ngrok` or `cloudflared` lets Paystack deliver real HMAC-signed `charge.success` webhooks directly to `/api/webhooks/paystack` locally alongside live SSE dashboard updates.
- **Isolated Integration Test Sandbox (`unittest` + Ephemeral `uvicorn` + Temp SQLite + Mocked `urllib`):**
  - **Why Chosen:** Eight backend test suites in [`backend-web/tests/`](backend-web/tests/) spin up an isolated HTTP server with temporary directories and mocked outbound HTTPS provider calls, exercising real FastAPI routes, JWT/RBAC rules, pagination, PDF output, Brevo payloads, and SSE streams without risking production data or external API rate limits.

---

## 5. Platforms & Infrastructure

- **GitHub (`https://github.com/stephenworld/PaySplit.git`):**
  - **Why Chosen:** Hosts version-controlled frontend and backend workspaces in one monorepo (`frontend-web/` + `backend-web/`), enabling automated deployments on push to both Vercel and Railway.
- **Railway — Backend & Persistent Database Hosting ([`railway.json`](backend-web/railway.json), [`Procfile`](backend-web/Procfile)):**
  - **Why Chosen:** Runs Uvicorn (`--proxy-headers --forwarded-allow-ips='*'`) with zero container boilerplate, built-in `/api/health` readiness monitoring, support for long-lived HTTP SSE connections (`X-Accel-Buffering: no`, `22s` heartbeats), clean environment variable management, and persistent SQLite storage via `RAILWAY_VOLUME_MOUNT_PATH`.
- **Vercel — Frontend Hosting ([`vercel.json`](frontend-web/vercel.json)):**
  - **Why Chosen:** Edge CDN delivery for static Vite builds with automatic SPA catch-all rewrites (`/(.*) -> /index.html`) so deep links and refreshes on `/dashboard/*` and `/admin/*` never `404`.

---

## 6. Quick-Reference Summary Matrix

| Category | Tool / Technology | Role in PaySplit | Why It Was Chosen |
| --- | --- | --- | --- |
| Language | **Python 3** | Backend API, split engine, PDF & email services | Clear financial logic, strong stdlib (`sqlite3`, `hmac`), rapid FastAPI iteration |
| Language | **JavaScript (ES Modules + JSX)** | React SPA, hooks, currency & API clients | Fast UI development, native browser API support, lightweight ESM bundling |
| Language | **SQL (SQLite) & HTML5/CSS3** | Relational ledger constraints & responsive/email UI | Atomic DB invariants (`UNIQUE`, `BEGIN IMMEDIATE`) & consistent cross-client layouts |
| Backend Framework | **FastAPI + Uvicorn + Pydantic** | REST/SSE endpoints, validation, RBAC (`require_admin`) | Async SSE performance, strict Pydantic boundaries, auto `/docs` in dev |
| Database | **SQLite (`paysplit.db`, WAL mode)** | Double-entry ledger, split rules, KYC, audit logs | Zero-config local setup, strict ACID transactions, single-volume Railway persistence |
| Frontend Stack | **React 19 + React Router 8 + Vite 8 + Tailwind CSS 4** | User & admin SPAs, responsive UI (`360px`+) | Modular reusable components (`DataTable`, `CurrencyInput`), fast HMR & Vite builds |
| Face Verification | **`@mediapipe/tasks-vision` + `getUserMedia`** | Live browser single-face detection during KYC | Zero third-party per-check cost, local WASM/model hosting, instant UX |
| Charts & PDFs | **Custom SVG (`DashboardCharts.jsx`) & Pure-Python PDF-1.4 (`pdf_service.py`)** | Cash flow/allocation charts & A4 statements/receipts | Crisp vector output and interactive charts without bloated chart/PDF binaries |
| Payments & Banks | **Paystack API & Signed Webhooks** | Bank resolve, Checkout (`shared`/DVA), payouts, `charge.success` | Unified Nigerian NUBAN resolution, `metadata.user_id` attribution, HMAC SHA-512 |
| Transactional Email | **Brevo HTTP v3 API (`email_layout.py`)** | Verification OTPs, receipts, payouts, support replies | Avoids cloud SMTP port blocks, delivers consistent branded **PaySplit** emails |
| Real-Time Sync | **FastAPI SSE (`GET /api/events/stream`) + `fetch` Stream** | Live UI updates without page reloads | Works cleanly over HTTP/Railway without extra WebSocket/Redis infrastructure |
| Infrastructure | **GitHub + Railway + Vercel** | Monorepo source control, API + volume host, SPA CDN | Seamless Git deploys, SSE & volume support on Railway, SPA rewrites on Vercel |
