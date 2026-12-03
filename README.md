# VeltrixHire

**Autonomous Multi-Tenant AI Recruitment & Live Skill-Verification SaaS**

> **Designed & Engineered by Md Shabbir Mia** · [`shabbirmia520@gmail.com`](mailto:shabbirmia520@gmail.com) · GitHub [`@shabbirmai124`](https://github.com/shabbirmai124)

VeltrixHire replaces slow keyword-matching Applicant Tracking Systems (ATS) with an end-to-end automated technical evaluation pipeline: deterministic PDF/DOCX resume ingestion, `768`-dimension L2-normalized semantic vector retrieval, prompt-injection-hardened Gemini Structured Outputs, a server-proctored 12-minute coding & scenario assessment room, and composite candidate leaderboards with multi-tenant workspace RBAC.

It runs **out of the box** in dual-mode:
1. **Standalone Zero-Config Local Workspace Mode**: Runs immediately with signed `HttpOnly` session cookies (`scrypt` + HMAC-SHA256) and a full pre-seeded in-memory workspace (**Acme Cloud Systems** — 3 engineering roles, 14 candidates, live pending assessment room, full employer CRUD, analytics, and team management) with zero external credentials required.
2. **Production Cloud Mode**: Seamlessly binds to **Supabase (Auth + PostgreSQL + `pgvector` + Private Storage RLS)**, **Google Gemini 2.5 Flash & `gemini-embedding-001`**, and **E2B Cloud Sandboxes** when environment variables are configured.

---

## System Architecture

```mermaid
flowchart TB
    subgraph Clients["Client Surfaces (Next.js 16 App Router + Tailwind CSS v4)"]
        PUB["Public Job Board (/jobs, /jobs/[id])"]
        CAN["Candidate 12-Min Assessment Room (/assessment/[id])"]
        DEMO["Interactive Demo Preview (/demo)"]
        DASH["Employer Workspace (/dashboard, /analytics, /team, /billing)"]
    end

    subgraph API["Integrated TypeScript API Layer (/api/v1/* & /api/auth/local)"]
        ROUTER["Catch-All API Dispatcher (route.ts)"]
        AUTH["Dual Auth Guard (Supabase JWT | Signed HttpOnly Cookie)"]
        PDF["Deterministic PDF/DOCX Stream Extractor (node:zlib)"]
        VEC["768-Dim L2 Vector Ranker & Hybrid Scorer"]
        AI["Gemini Structured Output Engine + Deterministic Fallback"]
        SBX["Python / TypeScript Syntax & E2B Sandbox Runner"]
    end

    subgraph Storage["Persistence & Cloud Engines"]
        PG["Supabase PostgreSQL + pgvector HNSW + RLS"]
        MEM["Seeded In-Memory Multi-Tenant Store (Demo / Local Mode)"]
        GEM["Google Gemini 2.5 Flash + gemini-embedding-001"]
        E2B["E2B Cloud Code Interpreter MicroVM"]
    end

    PUB -->|Multipart PDF/DOCX <= 5MB| ROUTER
    CAN -->|Timer Start / Telemetry / Run Code / Submit| ROUTER
    DEMO -->|Read-only Acme Cloud Seed| ROUTER
    DASH -->|Workspace CRUD, Semantic Search, CSV Export| ROUTER

    ROUTER --> AUTH
    ROUTER --> PDF
    ROUTER --> VEC
    ROUTER --> AI
    ROUTER --> SBX

    AUTH -->|Cloud Mode| PG
    AUTH -->|Local Mode| MEM
    AI -->|When GEMINI_API_KEY set| GEM
    SBX -->|When E2B_API_KEY set| E2B
```

---

## Key Engineering Decisions

### 1. Hybrid Semantic `pgvector` + Structured Rubric Scoring
Keyword filters reject strong systems engineers who express distributed-systems experience using alternative terminology, whereas pure unconstrained LLM prompts suffer from score drift across candidates. VeltrixHire enforces a reproducible mathematical scoring contract:

$$\text{match\_score} = 0.75 \times \text{rubric\_score} + 0.25 \times (\cos(\mathbf{v}_{\text{job}}, \mathbf{v}_{\text{cv}}) \times 100)$$

Candidates scoring `>= 70.0` automatically unlock the personalized 12-minute live verification room (`stage = "Testing"`). After submission and technical grading, the ranked leaderboard computes the final composite score:

$$\text{final\_score} = 0.40 \times \text{match\_score} + 0.60 \times \text{technical\_score}$$

- **Vector Geometry**: `768`-dimension embeddings (`gemini-embedding-001` or deterministic FNV-1a token hashing offline) are L2-normalized prior to cosine similarity and PostgreSQL `pgvector` HNSW indexing (`vector_cosine_ops`).
- **Two-Stage Semantic Search**: Employers can re-rank an entire candidate pool dynamically using free-text architectural queries (`POST /api/v1/jobs/:id/semantic-search`) without re-running LLM grading.

### 2. Defense-in-Depth Security & Prompt-Injection Hardening
- **Untrusted Data XML Fencing**: Extracted resume text is scrubbed and enclosed inside `<untrusted_candidate_cv>...</untrusted_candidate_cv>` delimiters with strict instructions forbidding instruction-following from inside candidate payloads.
- **Zero Client Rubric Leakage**: Assessment prompts store `expected_concepts` strictly server-side (`assessments` table / in-memory store). Candidate payloads (`AssessmentLobbyData`, `AssessmentStartData`) strip all grading criteria via `sanitizeQuestions()`.
- **CSV Formula Injection Neutralization**: Employer exports (`/api/v1/jobs/:id/export.csv`) neutralize leading `=`, `+`, `-`, `@`, `\t`, and `\r` characters before quoting cells so malicious candidate names cannot trigger spreadsheet formula execution.
- **Cryptographic Local Session Auth**: When running without Supabase, `/api/auth/local` hashes passwords using per-user 16-byte random salts with `crypto.scryptSync` (`N=16384`, 64-byte key), compares digests in constant time (`crypto.timingSafeEqual`), and issues HMAC-SHA256 signed `HttpOnly; SameSite=Lax` cookies (`veltrix_local_session`).
- **Multi-Tenant RBAC & Ownership Enforcement**: Every employer route verifies `employer_id` ownership and role permissions (`owner`, `recruiter`, `reviewer`) via `requireRole()` and database Row-Level Security (`supabase/schema.sql`).

### 3. Server-Authoritative 12-Minute Verification & Anti-Cheat Telemetry
- Calling `/api/v1/assessments/:id/start` locks `assessment_started_at` on the server with a strict `720s` limit (`+30s` network grace window). Refreshing the browser cannot reset the timer.
- The assessment room monitors browser `visibilitychange` focus losses (`tab_switches`) and large clipboard events `> 150` chars (`paste_burst_count`), streaming increments to `/telemetry` and surfacing an integrity summary (`Clean` vs `Flagged`) in the employer candidate dossier.
- Candidates can run syntax & structural verification inside an interactive Python / TypeScript editor backed by AST/delimiter static analysis and optional isolated **E2B Cloud MicroVM** execution (`E2B_API_KEY`).

### 4. Deterministic Pure-TypeScript PDF & DOCX Ingestion
- [`frontend/lib/server/pdf.ts`](./frontend/lib/server/pdf.ts) parses raw PDF object streams (`FlateDecode` decompression via `node:zlib`, `Tj`/`TJ` literal & array text operators) and DOCX ZIP archives (`word/document.xml` local header + Central Directory lookup) natively in Node.js with zero native C++/binary dependencies.
- Enforces strict `5 MB` size limits, extension/MIME checks, `%PDF` magic-header validation, and `MIN_READABLE_CHARS = 80` scanned-image rejection.

---

## Core Feature Surface

| Area | Route | Capabilities |
| :--- | :--- | :--- |
| **Landing & Architecture** | `/` | Product overview, scoring pipeline breakdown, live entrypoints |
| **Interactive Demo Preview** | `/demo` | **Acme Cloud Systems** workspace: 3 roles, 14 screened applicants, ranked table & Kanban board, candidate AI dossier drawer, CSV export, direct launch to the live 12-minute assessment room |
| **Public Job Board & Apply** | `/jobs`, `/jobs/[id]` | Filterable open engineering roles, instant PDF/DOCX resume screening & vector score feedback |
| **Live 12-Min Verification Room** | `/assessment/[id]` | Server-synced `12:00` timer, 3 tailored engineering scenarios, Python/TypeScript code sandbox, focus/paste integrity telemetry, automated grading & calendar booking when final score `>= 80` |
| **Employer Workspace** | `/dashboard` | Dual-mode authentication (Supabase or Local Workspace), Free Pilot / Pro quota tracking, pause/activate roles |
| **Role Creation & AI Polish** | `/dashboard/jobs/new` | Expand rough bullet points into structured JDs (`POST /api/v1/jobs/polish`) and generate 768-dim job vectors |
| **Candidate Leaderboard** | `/dashboard/jobs/[id]` | Composite score sorting, Kanban pipeline drag/stage control, semantic vector re-ranking, reviewer notes, CSV export, signed resume URLs |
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
├── .github/workflows/ci.yml        # GitHub Actions: Backend/API tests + tsc + ESLint + Next.js build
├── package.json                    # Root npm workspace scripts (dev, build, lint, typecheck, test)
├── supabase/schema.sql             # Production PostgreSQL + pgvector HNSW + RLS + RBAC schema
├── backend/Dockerfile              # Container specification reference
├── render.yaml                     # Cloud deployment blueprint
└── frontend/
    ├── app/                        # Next.js 16 App Router pages & /api/* route handlers
    │   ├── api/auth/local/         # Signed HttpOnly cookie session auth (no-Supabase local mode)
    │   ├── api/v1/[...path]/       # Unified TypeScript REST API dispatcher
    │   ├── assessment/[id]/        # Live 12-minute candidate verification & code sandbox room
    │   ├── dashboard/              # Employer workspace, job builder, leaderboards, analytics, team, billing
    │   ├── demo/                   # Pre-seeded Acme Cloud interactive preview
    │   └── jobs/                   # Public job board & candidate application flow
    ├── components/                 # Modular React UI components (AuthForm, CandidateDrawer, KanbanBoard, etc.)
    ├── lib/server/                 # Core server modules (ai, demo-data, handlers, local-auth, pdf, sandbox, store, vector)
    ├── tests/                      # Automated Node 22 TypeScript unit & integration tests
    ├── tsconfig.json               # Next.js strict TypeScript configuration
    └── tsconfig.test.json          # Isolated test build target (.test-dist)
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
- **Full Employer Sign-In**: Visit `http://localhost:3000/login` and click **Enter sample employer workspace (Acme Cloud)** (or register a new workspace at `/signup` — credentials & roles persist in the local session workspace).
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

GitHub Actions (`.github/workflows/ci.yml`) executes two automated workflows on every push/PR to `main` or `master`:
- **Backend & API Tests (TypeScript)**: Runs `npm test` across `vector.test.ts`, `pdf.test.ts`, `sandbox.test.ts`, and `handlers-and-auth.test.ts`.
- **Frontend (Next.js + TypeScript + ESLint)**: Runs `npm run typecheck`, `npm run lint`, and `npm run build`.

---

## Author

**Md Shabbir Mia**
- Email: `shabbirmia520@gmail.com`
- GitHub: [@shabbirmai124](https://github.com/shabbirmai124)
