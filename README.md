# VeltrixHire

**Autonomous Multi-Tenant AI Recruitment & Live Skill-Verification SaaS**

> **Designed & Engineered by Md Shabbir Mia** · [`shabbirmia520@gmail.com`](mailto:shabbirmia520@gmail.com) · GitHub [`@shabbirmai124`](https://github.com/shabbirmai124)

![VeltrixHire Platform Overview](./readme-images/01-platform-overview.jpg)

VeltrixHire replaces brittle keyword-matching Applicant Tracking Systems (ATS) with a deterministic, end-to-end technical verification pipeline: binary-validated PDF/DOCX resume ingestion, `768`-dimension L2-normalized semantic vector matching (`pgvector` HNSW), prompt-injection-hardened Gemini Structured Outputs, a server-proctored live Python & TypeScript coding assessment room, and multi-tenant employer leaderboards with immutable workspace audit logs and RBAC.

---

## Table of Contents

1. [Strict Language & Architecture Separation](#strict-language--architecture-separation)
2. [How Everything Works Under the Hood](#how-everything-works-under-the-hood)
3. [15 Website Screens & Architecture Gallery](#15-website-screens--architecture-gallery)
4. [Complete Repository Structure](#complete-repository-structure)
5. [How to Run This Project Locally (All Modes)](#how-to-run-this-project-locally-all-modes)
6. [Environment Variables Reference](#environment-variables-reference)
7. [API Surface Reference](#api-surface-reference)
8. [Free Cloud Hosting Guide ($0/month Stack)](#free-cloud-hosting-guide-0month-stack)
9. [Automated Testing, Linting & CI Quality Gates](#automated-testing-linting--ci-quality-gates)
10. [Employer authentication, credentials and request flow](./docs/authentication.md)

---

## Strict Language & Architecture Separation

| Layer | Directory | Strict Stack & Responsibility |
| :--- | :--- | :--- |
| **Backend API & AI Engine** | [`/backend`](./backend) | **Python 3.11 / 3.12 (`FastAPI` + `Pydantic v2` + `Uvicorn`)**, `PyMuPDF` (`fitz`) + stdlib PDF/DOCX extractor, `google-genai` (`gemini-2.5-flash` & `gemini-embedding-001`), L2-normalized `768`-dim cosine vector engine, isolated Python 3 AST execution sandbox (`sandbox_runner.py`), `supabase-py`, `pytest`, and `unittest`. |
| **Frontend UI & Edge BFF** | [`/frontend`](./frontend) | **TypeScript (strict mode) + Next.js 16 (App Router) + React 19 + Tailwind CSS v4**, `@supabase/ssr`, interactive Workspace, Talent Pool, Candidate Comparison, Kanban board, Audit Log viewer, Billing, and timed Assessment Room. |
| **Database & Vector Store** | [`/supabase`](./supabase/schema.sql) | **PostgreSQL + `pgvector` (`vector(768)` HNSW indexes)**, Supabase Auth triggers, Private Resume Storage (`60s` signed URLs), RPC semantic search (`match_applications_for_job`), and multi-tenant Row Level Security (RLS). |

### Dual Execution Architecture
1. **Standalone Zero-Config Local Mode (`http://localhost:3000`)**: Boots in one command (`npm run dev`) with signed `HttpOnly` HMAC session cookies (`scrypt`), pre-seeded **Acme Cloud Systems** sample data (`3` engineering roles, `14` candidates, and a live `pending` timed assessment), and real local **Python 3 AST-isolated sandbox execution** (`backend/app/services/sandbox_runner.py`) with zero API keys required.
2. **Split mode** (`Next.js` + `FastAPI`): Set `PYTHON_BACKEND_URL=http://127.0.0.1:8000` to forward workspace requests to FastAPI. FastAPI verifies either its own local cookie or a Supabase access token, depending on configuration. Its jobs router still uses in-memory storage.

### Employer authentication

Local signup and login use salted scrypt hashes and a seven-day signed `HttpOnly` cookie. Supabase users sign in through the browser SDK. Protected API calls send the Supabase access token as a bearer credential for server verification.

Supabase users can accept invitations under **Team access** with a confirmed email. Both servers resolve the active team by user ID. Apply [the updated schema](./supabase/schema.sql) before deploying and review the [membership checks](./docs/authentication.md#team-access).

**Upgrading a FastAPI client?** Keep the session cookie instead of reading `response.token`. Send `X-Requested-With: XMLHttpRequest` on local authentication POSTs and cookie-authenticated writes. See [the authentication guide](./docs/authentication.md) for the request sequence, credential handling, team permissions and a runnable smoke test.

---

## How Everything Works Under the Hood

1. **Semantic Job Publishing (`/dashboard/jobs/new`)**:
   - Recruiters draft a role (optionally expanding bullet notes via Gemini `/api/v1/jobs/polish`), configure a **Resume Pass Threshold (`50–90`, default `70`)** and **Timed Assessment Window (`5–30 minutes`, default `12`)**, and validate any scheduling URL (`http://` / `https://` only).
   - The backend generates a `768`-dimension L2-normalized job vector embedding (`gemini-embedding-001` or deterministic unit vector fallback) and persists it into PostgreSQL (`vector(768)`).
2. **Binary Resume Validation & Anti-Injection Screening (`/api/v1/jobs/:id/apply`)**:
   - Applicants upload a PDF or DOCX (`<= 5 MB`) without creating an account.
   - Python (`fitz`) and Node (`zlib`) inspect `%PDF-` / `PK` magic headers, guard ZIP decompression against zip bombs (`<= 10 MB` expanded XML ceiling), decode ToUnicode CMap hex PDF glyphs, and politely reject scanned image-only PDFs (`422`).
   - Extracted resume text is wrapped inside `<untrusted_candidate_cv>` XML tags before entering any LLM prompt so adversarial strings inside a CV cannot hijack scoring.
   - Alignment is scored mathematically:
     $$\text{Match Score} = 0.75 \times \text{Rubric Score} + 0.25 \times (\text{Cosine Similarity} \times 100)$$
3. **Autonomous Gatekeeper & Tailored Question Synthesis**:
   - Applicants meeting the role's `pass_threshold` automatically transition from `Applied` → `Testing` and receive 3 tailored architecture/debugging scenarios grounded in their resume claims and the role stack.
   - Grading rubrics (`expected_concepts`) are stripped server-side before returning assessment payloads to the browser.
4. **Server-Proctored Assessment Room & Real Python 3 Sandbox (`/assessment/[id]`)**:
   - Starting the exam writes `assessment_started_at` on the server so refreshing or switching browsers never resets the countdown timer (`+30s` grace window).
   - Client `visibilitychange` focus losses and `> 150`-character paste bursts stream to `/api/v1/assessments/:id/telemetry`.
   - Clicking **Run check** executes Python code in `backend/app/services/sandbox_runner.py` (AST whitelist validation, blocked `os`/`subprocess`/`open`/`eval`/`exec`/dunder escapes, `RLIMIT_CPU` + `2.5s` timeout) or seamlessly inside **E2B Cloud MicroVMs** when `E2B_API_KEY` is configured. Editor code and execution output persist across page reloads.
5. **Composite Ranking, Auto-Scheduling & Workspace Governance**:
   - Submitting answers evaluates each question against its rubric and computes:
     $$\text{Final Composite} = 0.40 \times \text{Match Score} + 0.60 \times \text{Technical Score}$$
   - Finalists scoring `>= 80.0` automatically unlock the employer's validated interview booking URL.
   - All workspace actions (`job.created`, `candidate.bulk_stage_changed`, `team.role_updated`, etc.) append to the immutable **Audit Log**, while CSV exports neutralize formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`).

---

## 15 Website Screens & Architecture Gallery

All 15 product screenshots and engineering blueprints live in [`./readme-images/`](./readme-images/).

### 1. Platform Command Overview & Interactive Scoring Simulator (`/`)
![VeltrixHire Platform Overview](./readme-images/01-platform-overview.jpg)

Pairs editorial B2B positioning with a live interactive **Hero Applicant Dossier Switcher**, an interactive **40/60 Weighted Scoring & Gate Simulator**, a 6-pillar Security & Compliance architecture grid, and transparent plan tiers (`Free Pilot`, `Veltrix Pro`, `Enterprise`).

---

### 2. Ranked Candidate Leaderboard & AI Dossier Drawer (`/demo` & `/dashboard/jobs/[id]`)
![Ranked Candidate Leaderboard and AI Dossier Drawer](./readme-images/02-candidate-leaderboard-dossier.jpg)

Ranks applicants by composite final score with stage filters, semantic vector search (`pgvector` cosine similarity), multi-select bulk actions, and an interactive **AI Dossier Slide-Over Drawer** displaying matched strengths, gaps, per-question critiques, reviewer notes, and signed resume links.

---

### 3. Multi-Stage Kanban Recruiting Pipeline (`/demo` & `/dashboard/jobs/[id]`)
![Multi-Stage Kanban Recruiting Pipeline](./readme-images/03-kanban-recruiting-pipeline.jpg)

Switches seamlessly between tabular ranking and a 5-stage Kanban workflow (**Applied → Testing → Completed → Shortlisted → Rejected**) backed by `PATCH /api/v1/applications/:id/stage`, surfacing match/technical scores and integrity indicators on every card.

---

### 4. Server-Proctored Live Assessment Room & Python 3 Sandbox (`/assessment/[id]`)
![Live 12-Minute Assessment Room and Code Sandbox](./readme-images/04-live-assessment-sandbox.jpg)

Enforces server-locked countdown timers (`5–30 min`) with live word counts, focus/paste integrity telemetry, reload-persistent scratchpad code/stdout, and a real **Python 3 AST-isolated execution runtime** (plus **E2B Cloud MicroVM** support).

---

### 5. Executive Hiring Analytics, Funnel & LLM Trace Logs (`/dashboard/analytics`)
![Hiring Analytics and Evaluation Trace Logs](./readme-images/05-hiring-analytics-traces.jpg)

Visualizes the **Hiring Conversion Funnel** (Applied → Passed CV Gate → Verified → Shortlisted), **Session Integrity Rate**, per-role average score comparisons, composite score distribution histograms, and live Gemini token/latency/cost traces.

---

### 6. Multi-Tenant Employer Workspace & Quick Role Builder (`/dashboard`)
![Employer Workspace and Role Builder](./readme-images/06-employer-workspace-builder.jpg)

Provides a persistent `256px` sidebar shell with active quota progress strips, quick role publishing (`JobBuilderModal`), inline role configuration/archival (`JobEditDrawer`), one-click candidate apply links, and direct pipeline drill-downs.

---

### 7. Dual-Mode Python FastAPI + Next.js System Architecture
![Dual-Mode Multi-Tenant System Architecture](./readme-images/07-system-architecture.png)

Illustrates clean boundary separation across `/frontend` (Next.js 16 + TypeScript + Tailwind CSS v4), `/backend` (Python 3.12 FastAPI + Pydantic v2 + PyMuPDF + Google GenAI + Python 3 AST sandbox), and `/supabase` (PostgreSQL + `pgvector` HNSW + Auth + Private Storage).

---

### 8. Two-Stage Hybrid Vector & Skill-Verification Pipeline
![Two-Stage Hybrid Vector and Skill Verification Pipeline](./readme-images/08-hybrid-scoring-pipeline.png)

Details the mathematical pipeline from raw PDF/DOCX extraction to `0.75 * rubric + 0.25 * cosine_similarity_pct` CV gating, followed by `0.40 * match_score + 0.60 * technical_score` ranking that prevents keyword stuffing.

---

### 9. Five-Layer Defense-in-Depth & Multi-Tenant Security Model
![Five-Layer Security and Multi-Tenant Isolation Model](./readme-images/09-security-isolation-layers.png)

Summarizes all five defensive controls: `<untrusted_candidate_cv>` XML prompt fencing, `scrypt` + HMAC-SHA256 `HttpOnly` sessions with CSRF Origin/`X-Requested-With` verification, strict `employer_id` ownership + RBAC (`owner / recruiter / reviewer`), URL/CSV formula sanitization, and AST-restricted sandbox execution.

---

### 10. GitHub Actions Dual-Job CI & Automated Quality Gates
![GitHub Actions CI and Automated Test Suite](./readme-images/10-ci-test-quality-gates.png)

Documents the continuous integration pipeline in [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) verifying both **`CI / Backend (FastAPI + pytest)`** and **`CI / Frontend (Next.js + TypeScript + ESLint)`** on pushes and pull requests targeting `main` or `master`.

---

### 11. Public Engineering Job Board & Live Search (`/jobs`)
![Public Engineering Job Board](./readme-images/11-public-job-board.jpg)

Public candidate career portal displaying active engineering roles with live keyword and location filtering, required skill chips, custom CV pass gates (`70+ gate`), assessment window badges (`12m check`), and direct application entrypoints.

---

### 12. Candidate PDF/DOCX Resume Upload & Instant Gatekeeper (`/jobs/[id]`)
![Candidate Resume Upload and Instant Gatekeeper](./readme-images/12-candidate-resume-apply.jpg)

Frictionless no-signup candidate upload experience accepting `.pdf` and `.docx` files (`<= 5 MB`) via drag-and-drop, returning instant alignment feedback (`Match Score`, matched strengths, missing gaps) and immediately unlocking `/assessment/[id]` when qualified.

---

### 13. Cross-Role Talent Pool Directory & Bulk Stage Transitions (`/dashboard/candidates`)
![Cross-Role Talent Pool and Bulk Stage Actions](./readme-images/13-talent-pool-bulk-actions.jpg)

Unified cross-role candidate directory enabling recruiters to search by keyword/skill, filter by role, minimum score (`>= 60`, `70`, `80`, `85`), stage, and session integrity (`Clean only` vs `Flagged only`), and apply bulk stage transitions cleanly.

---

### 14. Immutable Workspace Audit Log & Team RBAC Matrix (`/dashboard/audit` & `/dashboard/team`)
![Workspace Audit Log and Team RBAC](./readme-images/14-audit-log-team-rbac.jpg)

Chronological compliance ledger recording actor emails, RBAC roles (`owner`, `recruiter`, `reviewer`), event types (`candidate.bulk_stage_changed`, `team.role_updated`, `job.updated`), category filters, and formula-escaped audit CSV exports.

---

### 15. Side-by-Side Finalist Comparison & Workspace Plan Billing (`/dashboard/billing` & Comparison Drawer)
![Side-by-Side Candidate Comparison and Billing](./readme-images/15-candidate-comparison-billing.jpg)

Enables hiring panels to compare up to 3 shortlisted engineers side-by-side across final composite scores, CV match, technical answers, integrity telemetry, and strengths—alongside Free Pilot quota tracking and Pro upgrade onboarding (Stripe, bKash, Nagad, Bank Transfer).

---

## Complete Repository Structure

```text
.
├── .github/workflows/ci.yml       # Dual-job CI: Python (FastAPI + pytest) & Next.js (TS + ESLint + build)
├── package.json                   # Root workspace scripts (dev, build, test, test:python, typecheck, lint)
├── render.yaml                    # Render Docker web service blueprint for Python FastAPI backend
├── .env.example                   # Consolidated environment variable template
├── backend/                       # Python 3.12 FastAPI Microservice
│   ├── Dockerfile                 # Production container image (Python 3.12 + uv + uvicorn)
│   ├── pyproject.toml             # FastAPI, Pydantic v2, PyMuPDF, google-genai, supabase, pytest config
│   ├── requirements.txt           # Pip-compatible dependency manifest synced with pyproject.toml
│   ├── app/
│   │   ├── main.py                # FastAPI entrypoint, CORS, /health, router registration
│   │   ├── core/                  # Settings, scrypt/HMAC security, RBAC, sliding-window rate limiter
│   │   ├── models/schemas.py      # Pydantic v2 request/response contracts
│   │   ├── routers/               # public.py, jobs.py, assessments.py, workspace.py
│   │   └── services/              # pdf_parser, vector, ai_engine, sandbox_runner, sandbox, email, store
│   ├── scripts/seed_demo.py       # Idempotent demo seeder CLI for Supabase or local store
│   └── tests/                     # test_core.py (stdlib unittest) & test_api_fastapi.py (TestClient)
├── frontend/                      # TypeScript + Next.js 16 + React 19 + Tailwind CSS v4
│   ├── app/                       # App Router pages & BFF proxy routes (/api/v1/*, /api/auth/local)
│   ├── components/                # DashboardWorkspace, KanbanBoard, CandidateDrawer, CodeSandboxEditor, etc.
│   ├── lib/                       # Strict TS client, Supabase SSR helpers, server handlers & sandbox bridge
│   └── tests/                     # Node/TypeScript unit & integration tests
├── supabase/schema.sql            # PostgreSQL + pgvector HNSW schema, RPC, triggers, RLS, audit_logs
└── readme-images/                 # 15 product screenshots & engineering architecture diagrams
```

---

## How to Run This Project Locally (All Modes)

### Prerequisites
- **Node.js 22+** and **npm 10+**
- **Python 3.11 or 3.12** (built-in `python3` runs the local sandbox and core tests immediately; `pip` / `uv` activates the standalone FastAPI microservice)

---

### Mode 1 — Single-Command Zero-Config Full-Stack Mode (Recommended Quickstart)

Runs Next.js (frontend + edge BFF routes), built-in signed local authentication, Acme Cloud Systems demo workspace (`3` roles, `14` candidates), and real local **Python 3 AST-isolated sandbox execution** on a single port (`3000`) with **zero external accounts or API keys required**:

```bash
git clone https://github.com/shabbirmai124/VeltrixHire-Autonomous-Multi-Tenant-AI-Recruitment-Skill-Verification-SaaS.git
cd VeltrixHire-Autonomous-Multi-Tenant-AI-Recruitment-Skill-Verification-SaaS
npm install
npm run dev
```

Open `http://localhost:3000`:
- **Landing & Simulator**: `http://localhost:3000/`
- **No-Login Interactive Demo**: `http://localhost:3000/demo`
- **Public Job Board**: `http://localhost:3000/jobs`
- **Employer Sign-In**: `http://localhost:3000/login` → click **Enter Seeded Demo Workspace (Acme Cloud Systems)** (or sign in with `demo@acmecloud.dev` and the `DEMO_ACCOUNT_PASSWORD` configured for standalone Next.js)

> **Security & Secret Rotation Notice:** If any demo password, session signing key, or third-party API key (`SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `E2B_API_KEY`, `RESEND_API_KEY`, `LOCAL_SESSION_SECRET`) was previously committed to version control or shared in logs, it remains in git history—**rotate those secrets immediately** across all providers and set `LOCAL_SESSION_SECRET` cleanly in environment variables before deploying.

---

### Mode 2 — Split Python FastAPI Backend (Port `8000`) + Next.js Frontend (Port `3000`)

Run FastAPI and Next.js in separate terminals. For split local mode, the seeded account is `talent@acmecloud.dev`. The demo button works without a password.

```bash
# Terminal 1 — Start Python FastAPI Microservice (Port 8000)
cd backend
python3 -m venv .venv
source .venv/bin/activate        # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -e ".[dev]"
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# Terminal 2 — Start Next.js Frontend pointing to FastAPI (Port 3000)
cd frontend
PYTHON_BACKEND_URL=http://127.0.0.1:8000 npm run dev
```

FastAPI interactive OpenAPI docs are available at `http://127.0.0.1:8000/docs` and health at `http://127.0.0.1:8000/health`.

---

### Mode 3 — Split mode with Supabase Auth

1. In `frontend/.env.local` set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `PYTHON_BACKEND_URL`. Leave `NEXT_PUBLIC_API_URL` unset to use the Next.js proxy.
2. Copy `backend/.env.example` to `backend/.env` and set both `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Keep service credentials on FastAPI. Load that file with `uvicorn app.main:app --env-file .env --reload --port 8000` from `backend/`.
3. Apply [the database schema](./supabase/schema.sql) and register your frontend's `/auth/callback` and `/reset-password` URLs in Supabase.
4. Start Next.js from `frontend/` with `npm run dev`. Review [workspace roles and persistence](./docs/authentication.md#authorization-and-limits) before using shared workspaces.

---

### Mode 4 — Docker Backend Container (`backend/Dockerfile`)

```bash
cd backend
docker build -t veltrixhire-api .
docker run --rm -p 8000:8000 --env-file .env veltrixhire-api
```

---

## Environment Variables Reference

| Variable | Scope | Purpose | Required in Local Demo? |
| :--- | :--- | :--- | :--- |
| `PYTHON_BACKEND_URL` | Frontend Server | Routes `/api/v1/*` and `/api/auth/local` to Python FastAPI (`http://127.0.0.1:8000`) | Optional |
| `LOCAL_SESSION_SECRET` | Both | Dedicated HMAC-SHA256 signing secret per local issuer | Auto-generated in dev |
| `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_URL` | Frontend & Backend | Supabase project URL (`https://<ref>.supabase.co`) | Optional |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_ANON_KEY` | Frontend & Backend | Public Supabase client key | Optional |
| `SUPABASE_SERVICE_ROLE_KEY` | Server Only | Privileged server key for signed PDF links, vector RPC, and storage uploads | Optional |
| `GEMINI_API_KEY` | Server Only | Enables `gemini-2.5-flash` CV parsing, question synthesis, grading & `768`-dim embeddings | Optional (uses deterministic engine if unset) |
| `E2B_API_KEY` | Server Only | Upgrades Python sandbox execution from local AST isolation to E2B Cloud MicroVMs | Optional |
| `RESEND_API_KEY` & `RESEND_FROM_EMAIL` | Server Only | Sends automated assessment invites and shortlist notifications | Optional |
| `FRONTEND_ORIGIN` / `APP_PUBLIC_URL` | Backend | Allowed CORS origins and assessment invite deep links | Defaults to `http://localhost:3000` |

---

## API Surface Reference

- `GET /health` & `GET /api/v1/health` — Runtime health and integration readiness
- `GET/POST /api/auth/local` — Inspect the session or use `demo`, `login`, `signup` and `logout` in [local mode](./docs/authentication.md)
- `GET /api/v1/demo/workspace` & `GET /api/v1/demo/jobs/:id` — Public read-only demo workspace & leaderboards
- `GET /api/v1/public/jobs` & `GET /api/v1/public/jobs/:id` — Public active roles board with search/location filters
- `POST /api/v1/jobs/:id/apply` — Multipart PDF/DOCX resume ingestion, alignment scoring & assessment gating
- `GET /api/v1/assessments/:id`, `POST .../start`, `POST .../telemetry`, `POST .../run-code`, `POST .../submit` — Live assessment lifecycle & Python/TypeScript sandbox
- `GET/POST/PATCH/DELETE /api/v1/jobs`, `POST /api/v1/jobs/polish`, `GET .../leaderboard`, `GET .../export.csv`, `POST .../semantic-search` — Multi-tenant job pipelines
- `GET /api/v1/candidates`, `PATCH /api/v1/applications/:id/stage`, `POST /api/v1/applications/bulk-stage`, `GET/POST .../notes`, `GET .../resume-url` — Talent pool & dossier actions
- `GET /api/v1/analytics/overview`, `GET/PATCH /api/v1/team/settings`, `GET/POST/PATCH/DELETE /api/v1/team/members`, `GET /api/v1/audit-logs`, `GET /api/v1/audit-logs/export.csv`, `GET/POST /api/v1/billing/*` — Analytics, RBAC, audit compliance & billing

---

## Free Cloud Hosting Guide ($0/month Stack)

Deploy the entire **Next.js 16 + Python 3.12 FastAPI + PostgreSQL/pgvector + Gemini AI** architecture at **$0/month**:

| Service | Free Tier Plan | Hosts | Free Tier Limits |
| :--- | :--- | :--- | :--- |
| **Supabase** | Free Tier | PostgreSQL 16 + `pgvector`, Employer Auth, Private PDF Storage | 500 MB DB, 1 GB storage, 50k MAU |
| **Render** | Free Web Service (Docker) | Python 3.12 FastAPI (`render.yaml` + `backend/Dockerfile`) | 512 MB RAM, sleeps after 15m idle |
| **Vercel** | Hobby Free Tier | Next.js 16 Frontend (`frontend/` root directory), global CDN | Unlimited personal deployments |
| **Google AI Studio** | Free API Tier | `gemini-2.5-flash` & `gemini-embedding-001` | Generous free RPM/TPM quota |
| **Resend** | Free Tier | Candidate assessment invites & shortlist emails (optional) | 3,000 emails/month |
| **UptimeRobot** | Free Monitor | Pings Render `/health` every 14 mins to eliminate cold starts | 50 monitors |

### Deployment Walkthrough
1. **Provision Supabase (2 mins)**: Create a free project → open **SQL Editor** → execute [`supabase/schema.sql`](./supabase/schema.sql) → add `https://your-app.vercel.app/auth/callback` and `https://your-app.vercel.app/reset-password` under **Authentication → URL Configuration → Redirect URLs**.
2. **Deploy Python Backend to Render (3 mins)**: Create a new **Web Service** on Render from your GitHub repo (or use Blueprint [`render.yaml`](./render.yaml)) → **Root Directory**: `backend`, **Runtime**: `Docker`, **Health Check Path**: `/health`, **Plan**: `Free`. Add `ENVIRONMENT=production`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `FRONTEND_ORIGIN=https://your-app.vercel.app` and `APP_PUBLIC_URL=https://your-app.vercel.app`.
3. **Deploy Next.js Frontend to Vercel (2 mins)**: Import repository on Vercel → set **Root Directory** to `frontend` → set `NEXT_PUBLIC_APP_NAME=VeltrixHire`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `PYTHON_BACKEND_URL=https://your-render-api.onrender.com`.
4. **Keep Free Backend Warm (1 min)**: Create a free HTTP monitor on UptimeRobot targeting `https://your-render-api.onrender.com/health` every 14 minutes.

---

## Automated Testing, Linting & CI Quality Gates

```bash
# Run TypeScript and Python tests from the repository root
npm test

# Run Python backend unit/integration suite directly
npm run test:python
# Or with pytest inside backend/.venv:
pytest -v

# Test the schema and team permissions in a disposable PostgreSQL database
npm --prefix supabase/tests ci
npm --prefix supabase/tests test

# Strict Next.js route typegen + TypeScript check + ESLint + Production Build
npm run typecheck
npm run lint
npm run build
```

Both **`CI / Backend (FastAPI + pytest)`** and **`CI / Frontend (Next.js + TypeScript + ESLint)`** run automatically on pushes and pull requests targeting `main` or `master` via [`.github/workflows/ci.yml`](./.github/workflows/ci.yml).

---

## Author

**Md Shabbir Mia**
- Email: [`shabbirmia520@gmail.com`](mailto:shabbirmia520@gmail.com)
- GitHub: [@shabbirmai124](https://github.com/shabbirmai124)
