# VeltrixHire

**Autonomous Multi-Tenant AI Recruitment & Live Skill-Verification SaaS**

> **Designed & Engineered by Md Shabbir Mia** · [`shabbirmia520@gmail.com`](mailto:shabbirmia520@gmail.com) · GitHub [`@shabbirmai124`](https://github.com/shabbirmai124)

![VeltrixHire Platform Overview](./readme-images/01-platform-overview.jpg)

VeltrixHire replaces manual keyword-matching Applicant Tracking Systems (ATS) with an end-to-end automated technical evaluation pipeline: deterministic PDF/DOCX resume ingestion, `768`-dimension L2-normalized semantic vector retrieval, prompt-injection-hardened Gemini Structured Outputs, a server-proctored 12-minute coding & scenario assessment room, and composite candidate leaderboards with multi-tenant workspace RBAC.

It runs **out of the box** in dual mode:
1. **Standalone Zero-Config Local Workspace Mode**: Boots immediately with cryptographically signed `HttpOnly` session cookies (`scrypt` + HMAC-SHA256) and a pre-seeded multi-tenant workspace (**Acme Cloud Systems** — 3 engineering roles, 14 screened applicants, interactive candidate dossiers, and a live pending 12-minute verification room) with zero external environment keys required.
2. **Production Cloud Mode**: Seamlessly binds to **Supabase (Auth + PostgreSQL + `pgvector` + Private Storage RLS)**, **Google Gemini 2.5 Flash & `gemini-embedding-001`**, and **E2B Cloud Sandboxes** when cloud credentials are configured.

---

## Visual Product Showcase & Engineering Gallery (10 Views)

All high-resolution product visuals and architectural blueprints below are stored in [`./readme-images/`](./readme-images/).

### 1. Platform Command Overview & Semantic Scorecard (`/`)
![VeltrixHire Platform Overview](./readme-images/01-platform-overview.jpg)

**Engineering & Product Summary:**
The entry landing surface pairs concise positioning (*"Verify Real Engineering Skill, Not Keywords"*) with a real-time evaluation telemetry breakdown. Every candidate entering the funnel is scored deterministically using `768`-dimension vector cosine similarity, structured Gemini rubric critique, and proctored assessment completion status before appearing in employer queues.

---

### 2. Ranked Candidate Leaderboard & AI Dossier Drawer (`/demo` & `/dashboard/jobs/[id]`)
![Ranked Candidate Leaderboard and AI Dossier Drawer](./readme-images/02-candidate-leaderboard-dossier.jpg)

**Engineering & Product Summary:**
Displays all applicants ordered by composite final score (`0.40 * match_score + 0.60 * technical_score`) alongside tabular resume fit, live technical score, integrity verification state, and pipeline stage. Clicking any candidate opens the right-side **AI Dossier Slide-Over Drawer** containing extracted strengths, missing skill gaps, strongest verified project notes, per-question rubric critiques, collaborative reviewer notes, and 60-second signed PDF resume download links.

---

### 3. Multi-Stage Kanban Recruiting Pipeline (`/demo` & `/dashboard/jobs/[id]`)
![Multi-Stage Kanban Recruiting Pipeline](./readme-images/03-kanban-recruiting-pipeline.jpg)

**Engineering & Product Summary:**
Allows engineering leads and recruiters to toggle between the ranked tabular view and a 5-stage operational Kanban board (**Applied → Testing → Completed → Shortlisted → Rejected**). Stage transitions persist immediately (`PATCH /api/v1/applications/:id/stage`), while each card surfaces tabular match percentages, years of experience, top matched skills, and anti-cheat integrity badges at a glance.

---

### 4. Server-Proctored 12-Minute Live Assessment Room & Code Sandbox (`/assessment/[id]`)
![Live 12-Minute Assessment Room and Code Sandbox](./readme-images/04-live-assessment-sandbox.jpg)

**Engineering & Product Summary:**
Unlocked automatically for candidates passing the `70.0+` hybrid CV gate. Clicking **Start Verification** stamps `assessment_started_at` on the server (`720s` clock + `30s` grace window) so browser refreshes cannot reset time. Candidates answer 3 role-tailored engineering scenarios while executing code in a dual-language **Python / TypeScript syntax-verified sandbox** (upgradable to isolated **E2B Cloud MicroVMs** via `E2B_API_KEY`). Browser `visibilitychange` focus losses and `> 150`-char clipboard pastes stream live to `/telemetry`.

---

### 5. Hiring Analytics, Composite Score Histogram & AI Trace Logs (`/dashboard/analytics`)
![Hiring Analytics and Evaluation Trace Logs](./readme-images/05-hiring-analytics-traces.jpg)

**Engineering & Product Summary:**
Provides hiring managers with full funnel conversion telemetry—total applicants, `70+` CV gate pass rate, verified & shortlisted counts, mean evaluation latency (`ms`), cumulative token throughput, and estimated USD LLM spend. Includes a bucketed composite score histogram (`0–39`, `40–59`, `60–79`, `80–100`) and a live trace audit log covering `job_polish`, `job_embedding`, `resume_parse`, `semantic_search`, and `assessment_grade` operations.

---

### 6. Multi-Tenant Employer Workspace & Semantic Role Builder (`/dashboard` & `/dashboard/jobs/new`)
![Employer Workspace and Role Builder](./readme-images/06-employer-workspace-builder.jpg)

**Engineering & Product Summary:**
Manages active hiring pipelines, Free Pilot / Veltrix Pro plan quotas (`15` automated screenings and `1` active role quota on Free Pilot enforced with HTTP `402`), one-click public apply link sharing, and pipeline pause/resume controls. The Role Builder supports LLM expansion of rough bullet notes into structured job descriptions (`POST /api/v1/jobs/polish`), `768`-dim target embedding generation, and configurable Calendly auto-booking for verified scores `>= 80.0`.

---

### 7. Dual-Mode Multi-Tenant System Architecture
![Dual-Mode Multi-Tenant System Architecture](./readme-images/07-system-architecture.png)

**Architecture Breakdown:**
- **Client Surfaces (`frontend/app/**`)**: Server-rendered and interactive React 19 views styled with Tailwind CSS v4 hairline tokens.
- **Unified API Core (`frontend/app/api/v1/[...path]/route.ts` & `frontend/lib/server/**`)**: Pure TypeScript handler layer dispatching auth, PDF/DOCX extraction (`node:zlib`), vector ranking, Gemini orchestration, and code verification.
- **Pluggable Persistence Tier**: Operates identically against either the pre-seeded in-memory multi-tenant store (zero config) or production **Supabase PostgreSQL + `pgvector` HNSW + RLS**.

---

### 8. Two-Stage Hybrid Vector & Live Skill-Verification Scoring Pipeline
![Two-Stage Hybrid Vector and Skill Verification Pipeline](./readme-images/08-hybrid-scoring-pipeline.png)

**Mathematical Contract:**
1. **CV Match Formula**: `match_score = 0.75 * rubric_score + 0.25 * (cosine_similarity * 100)` across L2-normalized `768`-dim embeddings.
2. **Automated Gatekeeper**: `match_score >= 70.0` advances the candidate from `Applied` to `Testing` and unlocks 3 scenario questions tailored to their resume.
3. **Final Composite Formula**: `final_score = 0.40 * match_score + 0.60 * technical_score`. Candidates reaching `>= 80.0` automatically unlock the employer's scheduling calendar URL.

---

### 9. Five-Layer Defense-in-Depth & Multi-Tenant Security Model
![Five-Layer Security and Multi-Tenant Isolation Model](./readme-images/09-security-isolation-layers.png)

**Hardened Controls:**
- **Layer 1 (`ai.ts`)**: Wraps untrusted resume text inside `<untrusted_candidate_cv>...</untrusted_candidate_cv>` XML boundaries with passive-data system prompts to neutralize prompt injection.
- **Layer 2 (`local-auth.ts`)**: Hashes local employer passwords with per-user 16-byte random salts (`crypto.scryptSync`) verified via `crypto.timingSafeEqual` inside `HttpOnly; SameSite=Lax` HMAC-SHA256 session cookies.
- **Layer 3 (`handlers.ts` & `supabase/schema.sql`)**: Enforces `employer_id` ownership (`403 Forbidden`) across every dashboard, leaderboard, note, resume signed URL (`60s`), and RBAC endpoint (`owner`, `recruiter`, `reviewer`).
- **Layer 4 (`assessments`)**: Strips server-side `expected_concepts` before sending questions (`sanitizeQuestions()`), locks the `720s` clock on `/start`, flags overtime (`>750s`), and blocks duplicate submissions.
- **Layer 5 (`pdf.ts` & `export.csv`)**: Validates `5MB` upload ceilings and genuine `%PDF` / DOCX ZIP headers, isolates untrusted Python in E2B MicroVMs, and escapes leading formula characters (`=`, `+`, `-`, `@`, `\t`, `\r`) in exported CSV spreadsheets.

---

### 10. GitHub Actions Dual-Job CI & 17-Test TypeScript Suite
![GitHub Actions CI and Automated Test Suite](./readme-images/10-ci-test-quality-gates.png)

**Continuous Verification Pipeline (`.github/workflows/ci.yml`):**
- **Job 1 — Backend & API Tests (`npm test`)**: Compiles server modules and runs 17 tests across `vector.test.ts` (5 tests), `pdf.test.ts` (4 tests), `sandbox.test.ts` (4 tests), and `handlers-and-auth.test.ts` (4 integration suites) using Node 22's native test runner.
- **Job 2 — Frontend & Production Build**: Executes workspace dependency installation, `tsc --noEmit` strict typecheck, `eslint` (`eslint-config-next` + TypeScript rules), and `next build`.

---

## Core Feature Surface

| Area | Route | Capabilities |
| :--- | :--- | :--- |
| **Landing & Architecture** | `/` | Product overview, scoring pipeline breakdown, live entrypoints |
| **Interactive Demo Preview** | `/demo` | **Acme Cloud Systems** workspace: 3 roles, 14 screened applicants, ranked table & Kanban board, candidate AI dossier drawer, CSV export, direct launch to live 12-min assessment |
| **Public Job Board & Apply** | `/jobs`, `/jobs/[id]` | Filterable open engineering roles, instant PDF/DOCX resume screening & vector score feedback |
| **Live 12-Min Verification Room** | `/assessment/[id]` | Server-synced `12:00` timer, 3 tailored engineering scenarios, Python/TypeScript code sandbox, focus/paste integrity telemetry, automated grading & calendar booking when final score `>= 80` |
| **Employer Workspace** | `/dashboard` | Dual-mode authentication (Supabase or Local Workspace), Free Pilot / Pro quota tracking, pause/activate roles |
| **Role Creation & AI Polish** | `/dashboard/jobs/new` | Expand rough bullet points into structured JDs (`POST /api/v1/jobs/polish`) and generate 768-dim job vectors |
| **Candidate Leaderboard** | `/dashboard/jobs/[id]` | Composite score sorting, Kanban pipeline stage control, semantic vector re-ranking, reviewer notes, CSV export, signed resume URLs |
| **Hiring Analytics & Traces** | `/dashboard/analytics` | Funnel conversion metrics, composite score histogram, per-operation LLM token counts, latency & cost logs |
| **Team & Scheduling RBAC** | `/dashboard/team` | Invite/remove `recruiter` & `reviewer` teammates, configure workspace Calendly auto-booking threshold |
| **Plans & Billing** | `/dashboard/billing` | Plan usage tracking, Stripe global checkout + Bangladesh regional onboarding (`bKash` / `Nagad` / `Bank`) |

---

## API Reference (`/api/v1/*` & `/api/auth/local`)

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` & `/api/v1/health` | Public | Runtime health & subsystem status (`database`, `ai_engine`, `e2b`) |
| `POST` / `GET` | `/api/auth/local` | Cookie | Local employer signup, login, sample demo login (`talent@acmecloud.dev`), logout |
| `GET` | `/api/v1/demo/workspace` | Public | Seeded Acme Cloud workspace (3 roles, 14 candidates, leaderboard dossiers) |
| `GET` | `/api/v1/public/jobs` & `/api/v1/public/jobs/:id` | Public | Search/filter active public engineering roles |
| `POST` | `/api/v1/jobs/:id/apply` | Public | Upload PDF/DOCX resume -> parse -> hybrid match score -> optional assessment |
| `GET` | `/api/v1/assessments/:id` | Public (ID-scoped) | Assessment lobby state (questions remain hidden until `/start`) |
| `POST` | `/api/v1/assessments/:id/start` | Public (ID-scoped) | Lock server `720s` clock and reveal sanitized questions |
| `POST` | `/api/v1/assessments/:id/telemetry` | Public (ID-scoped) | Record tab switches & paste bursts |
| `POST` | `/api/v1/assessments/:id/run-code` | Public (ID-scoped) | Run Python/TypeScript syntax check or E2B microVM execution |
| `POST` | `/api/v1/assessments/:id/submit` | Public (ID-scoped) | Grade answers, compute composite score, reveal booking link if `>= 80` |
| `GET` / `POST` | `/api/v1/jobs` | Employer | List pipelines or publish role (`402` Free Pilot > 1 active role guard) |
| `POST` | `/api/v1/jobs/polish` | Employer | Expand rough role bullets into structured technical JD |
| `PATCH` | `/api/v1/jobs/:id` | Employer (Owner) | Toggle active/paused status or update metadata |
| `GET` | `/api/v1/jobs/:id/leaderboard` | Employer | Ranked candidates, dossiers, integrity flags, and summary metrics |
| `POST` | `/api/v1/jobs/:id/semantic-search` | Employer | Re-rank pipeline candidates by vector cosine similarity |
| `GET` | `/api/v1/jobs/:id/export.csv` | Employer | Formula-injection-safe CSV download of ranked leaderboard |
| `PATCH` | `/api/v1/applications/:id/stage` | Employer | Move candidate stage (`Applied`, `Testing`, `Completed`, `Shortlisted`, `Rejected`) |
| `GET` / `POST` | `/api/v1/applications/:id/notes` | Employer | Read/add collaborative interviewer evaluation notes |
| `GET` | `/api/v1/applications/:id/resume-url` | Employer | Generate 60-second signed Storage download URL |
| `GET` | `/api/v1/analytics/overview` | Employer | Pipeline funnel KPIs, histogram buckets, token/cost trace table |
| `GET` / `PATCH` | `/api/v1/team/settings` | Employer (Owner for PATCH) | Update company profile & Calendly auto-booking URL |
| `GET` / `POST` / `DELETE` | `/api/v1/team/members`, `/invite`, `/members/:id` | Employer (Owner) | Multi-tenant RBAC teammate management |
| `GET` / `POST` | `/api/v1/billing/status`, `/upgrade-request` | Employer | Quota status and plan upgrade submission |

---

## Repository Structure

```text
VeltrixHire/
VeltrixHire/
├── .github/
│   └── workflows/
│       └── ci.yml                          # YAML: Automated Pytest (Python) + tsc & Next.js build (TypeScript)
├── PROJECT_RULES.md                        # Markdown: Locked Python + TypeScript architecture rules
├── GOAL_TRACKER.md                         # Markdown: 7-day execution checklist
├── render.yaml                             # YAML: Cloud deployment blueprint (Render Python + Vercel TS)
├── readme-images/                          # PNG/SVG: UI screenshots & Mermaid architecture diagrams
├── supabase/
│   └── schema.sql                          # SQL: PostgreSQL + pgvector HNSW + RLS + RBAC schema
├── backend/                                # PYTHON 3.11+ ONLY (.py)
│   ├── Dockerfile                          # Docker: Python 3.11-slim container spec
│   ├── requirements.txt                    # TXT: Locked Python dependencies (fastapi, google-genai, pymupdf)
│   ├── .env                                # ENV: Secret Supabase & Gemini API keys
│   ├── seed_demo.py                        # PYTHON: Populates Acme Cloud read-only demo jobs & candidates
│   ├── app/
│   │   ├── __init__.py                     # PYTHON: Package initializer
│   │   ├── main.py                         # PYTHON: FastAPI entry point, CORS, rate limiter & router registration
│   │   ├── core/
│   │   │   ├── config.py                   # PYTHON: Environment variable loader & validation
│   │   │   └── security.py                 # PYTHON: Supabase JWT verification & multi-tenant RBAC guard
│   │   ├── schemas/
│   │   │   ├── job_schema.py               # PYTHON: Pydantic v2 models for job creation & AI description polish
│   │   │   ├── application_schema.py       # PYTHON: Pydantic v2 structured output models for CV extraction
│   │   │   └── assessment_schema.py        # PYTHON: Pydantic v2 models for custom exam generation & grading
│   │   ├── services/
│   │   │   ├── pdf_service.py              # PYTHON: PyMuPDF text extraction & corrupted/empty PDF validation
│   │   │   ├── ai_service.py               # PYTHON: Gemini 2.5 Flash structured parsing, questions & grading
│   │   │   ├── vector_service.py           # PYTHON: text-embedding-004 (768-dim) & cosine similarity math
│   │   │   └── sandbox_service.py          # PYTHON: Safe technical scenario & code evaluation rubric engine
│   │   └── api/
│   │       ├── v1_router.py                # PYTHON: Unified /api/v1/* endpoint dispatcher
│   │       ├── auth_routes.py              # PYTHON: Employer session & quota initialization endpoints
│   │       ├── job_routes.py               # PYTHON: Job CRUD, AI job polish & public job detail routes
│   │       ├── application_routes.py       # PYTHON: PDF upload, Supabase storage, hybrid match & 70+ gate
│   │       ├── assessment_routes.py        # PYTHON: Timed 12-min exam delivery & server-enforced submission
│   │       └── dashboard_routes.py         # PYTHON: Ranked leaderboard, signed PDF URLs, analytics & billing
│   └── tests/
│       └── test_api.py                     # PYTHON: Automated pytest unit & integration test suite
└── frontend/                               # TYPESCRIPT ONLY (.ts / .tsx)
    ├── package.json                        # JSON: Frontend dependencies (next, react, lucide-react, supabase)
    ├── tsconfig.json                       # JSON: Strict TypeScript compiler configuration
    ├── .env.local                          # ENV: Public API URL & Supabase Anon key
    ├── lib/
    │   ├── supabase.ts                     # TYPESCRIPT: Browser Supabase Auth client
    │   ├── api-client.ts                   # TYPESCRIPT: Typed HTTP client calling Python FastAPI (/api/v1/*)
    │   └── types.ts                        # TYPESCRIPT: Shared interfaces (Job, Candidate, Assessment, Leaderboard)
    ├── components/
    │   ├── AuthForm.tsx                    # TSX: Dark-mode Employer Sign-In / Sign-Up component
    │   ├── Navbar.tsx                      # TSX: VeltrixHire navigation & Free Pilot quota progress bar
    │   ├── JobBuilderModal.tsx             # TSX: Create Job form with 'AI Polish Description' trigger
    │   ├── CandidateDrawer.tsx             # TSX: Slide-over AI critique, integrity log & signed CV download
    │   ├── KanbanBoard.tsx                 # TSX: Candidate pipeline stages (Testing, Shortlisted, Rejected)
    │   ├── CodeSandboxEditor.tsx           # TSX: Distraction-free technical verification answer box
    │   └── UpgradeModal.tsx                # TSX: SaaS Free Pilot vs Pro ($49/mo | BDT 4,999/mo) modal
    └── app/
        ├── layout.tsx                      # TSX: Root Next.js App Router layout & fonts
        ├── page.tsx                        # TSX: High-converting landing page + '1-Click Live Demo' CTA
        ├── login/
        │   └── page.tsx                    # TSX: Employer authentication page
        ├── assessment/
        │   └── [id]/
        │       └── page.tsx                # TSX: Live 12-minute candidate verification & anti-cheat room
        ├── demo/
        │   └── page.tsx                    # TSX: Pre-seeded Acme Cloud read-only interactive preview
        ├── jobs/
        │   └── [id]/
        │       └── page.tsx                # TSX: Public job listing & drag-and-drop PDF upload flow
        └── dashboard/
            ├── layout.tsx                  # TSX: Protected Employer workspace wrapper
            ├── page.tsx                    # TSX: Active jobs overview, analytics & quick links
            ├── jobs/
            │   └── [id]/
            │       └── page.tsx            # TSX: Ranked candidate leaderboard & slide-over inspection
            └── billing/
                └── page.tsx                # TSX: Subscription tiers & usage entitlement management

```

---

## Quick Local Setup

### Prerequisites
- **Node.js 22+** and **npm 10+**

### 1. Run Immediately (Zero-Config Local Mode)
```bash
git clone https://github.com/shabbirmai124/VeltrixHire-Autonomous-Multi-Tenant-AI-Recruitment-Skill-Verification-SaaS.git
cd VeltrixHire-Autonomous-Multi-Tenant-AI-Recruitment-Skill-Verification-SaaS
npm install
npm run dev
```

Open `http://localhost:3000`:
- **Interactive Preview**: Visit `http://localhost:3000/demo` for 3 pre-seeded roles and 14 candidates, or click **Try live 12-min test** to play the assessment room.
- **Full Employer Sign-In**: Visit `http://localhost:3000/login` and click **Enter sample employer workspace (Acme Cloud)** (or register a new workspace at `/signup`).
  - Sample employer account: `talent@acmecloud.dev` / `VeltrixDemo2026!`

### 2. Production Cloud Configuration (Optional)
Create `frontend/.env.local` using keys from [`.env.example`](./.env.example):
- **Supabase**: Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`, then execute [`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL Editor.
- **Gemini AI**: Set `GEMINI_API_KEY` (and optional `GEMINI_FLASH_MODEL`, `GEMINI_EMBEDDING_MODEL`).
- **E2B Code Sandbox**: Set `E2B_API_KEY` to enable isolated microVM Python execution in the 12-minute assessment room.
- **Session Signing Secret**: Set `LOCAL_SESSION_SECRET` when running local mode across multiple processes.

---

## Automated Testing & CI Verification

All quality checks run directly via root npm workspace scripts:

```bash
# 1. Run TypeScript unit & integration suite (vector math, PDF/DOCX parser, sandbox, auth & API handlers)
npm test

# 2. Strict TypeScript check
npm run typecheck

# 3. ESLint validation
npm run lint

# 4. Production Next.js build
npm run build
```

---

## Author

**Md Shabbir Mia**
- Email: [`shabbirmia520@gmail.com`](mailto:shabbirmia520@gmail.com)
- GitHub: [@shabbirmai124](https://github.com/shabbirmai124)
