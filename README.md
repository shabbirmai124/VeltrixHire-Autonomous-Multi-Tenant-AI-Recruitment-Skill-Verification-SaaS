# VeltrixHire

**Autonomous Multi-Tenant AI Recruitment & Skill-Verification SaaS**

VeltrixHire eliminates manual keyword resume filtering by combining deterministic PDF/DOCX ingestion, `768`-dimension semantic `pgvector` retrieval, prompt-injection-hardened Gemini Structured Outputs, and a server-proctored 12-minute technical verification engine.

---

## System Architecture

![VeltrixHire Multi-Tenant System Architecture](./readme-images/architecture-diagram.svg)

```mermaid
flowchart LR
    C[Candidate Browser] -->|PDF/DOCX Upload <=5MB| FE[Next.js 16 App Router]
    E[Employer Browser] -->|Supabase Auth JWT| FE
    FE -->|REST + Bearer JWT| API[FastAPI Python 3.12]
    API -->|PyMuPDF + XML Fence| GEM[Gemini 2.5 Flash & Embedding 001]
    API -->|Service Role + Vector Ops| DB[(Supabase PostgreSQL + pgvector + RLS)]
    API -->|Private PDF Signed URLs 60s| ST[(Supabase Storage: resumes)]
```

![VeltrixHire Autonomous Candidate Screening Pipeline](./readme-images/scoring-pipeline.svg)

---

## Key Computer Science & Engineering Decisions

### 1. Why Hybrid `pgvector` + Structured LLM Rubrics Beat Keyword ATS
Keyword filters fail when qualified engineers describe distributed systems using different terminology, while pure LLMs without retrieval lack repeatable semantic grounding. VeltrixHire scores every candidate on a deterministic hybrid formula:

`match_score = 0.75 * rubric_score + 0.25 * (cosine_similarity * 100)`

- **Embeddings**: `gemini-embedding-001` truncated to `768` dimensions and L2-normalized prior to `pgvector` HNSW cosine distance calculation.
- **Deterministic Extraction**: `gemini-2.5-flash` at `temperature=0.1` with strict Pydantic v2 `response_schema` and `tenacity` exponential backoff retries.
- **Gatekeeper**: Candidates scoring `>= 70` unlock a tailored 3-scenario verification test; `final_score = 0.40 * match_score + 0.60 * technical_score`.

### 2. Prompt-Injection Defense & Multi-Tenant Isolation
- **XML Untrusted Data Fencing**: Raw extracted CV text is wrapped inside `<untrusted_candidate_cv>...</untrusted_candidate_cv>` delimiters with explicit system instructions treating CV content strictly as passive data.
- **Zero Client Trust**: Protected FastAPI routes verify Supabase Bearer JWTs (`auth.get_user`) and enforce `employer_id` ownership before returning leaderboards or generating 60-second signed PDF URLs from the private `resumes` bucket.
- **Sanitized Candidate Tests**: `expected_concepts` and grading rubrics are stored server-side and stripped from candidate-facing assessment payloads.

### 3. Server-Authoritative Anti-Cheat Telemetry
- `assessment_started_at` is locked server-side on `/start` (`720s` clock + `30s` grace) so browser refreshes cannot reset remaining time.
- Browser `visibilitychange` focus losses (`tab_switches`) and `onPaste` bursts `> 150` chars (`paste_burst_count`) flow into the employer integrity badge.

---

## Repository Structure

```text
VeltrixHire/
├── .github/
│   └── workflows/
│       └── ci.yml                          # YAML: Automated Pytest (Python) + tsc & Next.js build (TypeScript)
├── PROJECT_RULES.md                        # Markdown: Locked Python + TypeScript architecture rules
├── GOAL_TRACKER.md                         # Markdown: 7-day execution checklist
├── render.yaml                             # YAML: Cloud deployment blueprint (Render Python + Vercel TS)
├── readme-images/                          # PNG/SVG: UI screenshots & architecture diagrams
│   ├── architecture-diagram.svg            # SVG: Multi-tenant Next.js + FastAPI + Supabase + Gemini topology
│   └── scoring-pipeline.svg                # SVG: Hybrid CV match + 12-min verification pipeline
├── supabase/
│   └── schema.sql                          # SQL: PostgreSQL + pgvector HNSW + RLS + RBAC schema
├── backend/                                # PYTHON 3.11+ ONLY (.py)
│   ├── Dockerfile                          # Docker: Python 3.12-slim container spec
│   ├── pyproject.toml                      # TOML: uv / PEP 621 backend package manifest
│   ├── requirements.txt                    # TXT: Locked Python dependencies (fastapi, google-genai, pymupdf)
│   ├── .env.example                        # ENV: Secret Supabase & Gemini API key template (.env is gitignored)
│   ├── seed_demo.py                        # PYTHON: Populates Acme Cloud read-only demo jobs & candidates
│   ├── app/
│   │   ├── __init__.py                     # PYTHON: Package initializer
│   │   ├── main.py                         # PYTHON: FastAPI entry point, CORS, rate limiter & router registration
│   │   ├── core/
│   │   │   ├── __init__.py                 # PYTHON: Core package initializer
│   │   │   ├── config.py                   # PYTHON: Environment variable loader & validation
│   │   │   └── security.py                 # PYTHON: Supabase JWT verification & multi-tenant RBAC guard
│   │   ├── schemas/
│   │   │   ├── __init__.py                 # PYTHON: Schemas package initializer
│   │   │   ├── job_schema.py               # PYTHON: Pydantic v2 models for job creation & AI description polish
│   │   │   ├── application_schema.py       # PYTHON: Pydantic v2 structured output models for CV extraction
│   │   │   └── assessment_schema.py        # PYTHON: Pydantic v2 models for custom exam generation & grading
│   │   ├── services/
│   │   │   ├── __init__.py                 # PYTHON: Services package initializer
│   │   │   ├── pdf_service.py              # PYTHON: PyMuPDF text extraction & corrupted/empty PDF validation
│   │   │   ├── ai_service.py               # PYTHON: Gemini 2.5 Flash structured parsing, questions & grading
│   │   │   ├── vector_service.py           # PYTHON: gemini-embedding-001 (768-dim) & cosine similarity math
│   │   │   ├── sandbox_service.py          # PYTHON: Safe technical scenario & code evaluation rubric engine
│   │   │   └── demo_store.py               # PYTHON: Acme Cloud demo workspace & in-memory fallback store
│   │   └── api/
│   │       ├── __init__.py                 # PYTHON: API package initializer
│   │       ├── v1_router.py                # PYTHON: Unified /api/v1/* endpoint dispatcher
│   │       ├── auth_routes.py              # PYTHON: Employer session, workspace settings & RBAC endpoints
│   │       ├── job_routes.py               # PYTHON: Job CRUD, AI job polish & public job detail routes
│   │       ├── application_routes.py       # PYTHON: PDF upload, Supabase storage, hybrid match & 70+ gate
│   │       ├── assessment_routes.py        # PYTHON: Timed 12-min exam delivery & server-enforced submission
│   │       └── dashboard_routes.py         # PYTHON: Ranked leaderboard, signed PDF URLs, analytics & billing
│   └── tests/
│       ├── __init__.py                     # PYTHON: Test package initializer
│       └── test_api.py                     # PYTHON: Automated pytest unit & integration test suite
└── frontend/                               # TYPESCRIPT ONLY (.ts / .tsx)
    ├── package.json                        # JSON: Frontend dependencies (next, react, lucide-react, supabase)
    ├── tsconfig.json                       # JSON: Strict TypeScript compiler configuration
    ├── .env.local.example                  # ENV: Public API URL & Supabase Anon key template
    ├── lib/
    │   ├── supabase.ts                     # TYPESCRIPT: Browser Supabase Auth client
    │   ├── api-client.ts                   # TYPESCRIPT: Typed HTTP client calling /api/v1/*
    │   ├── config.ts                       # TYPESCRIPT: App & environment helpers
    │   ├── api.ts                          # TYPESCRIPT: Authenticated fetch & CSV export helpers
    │   └── types.ts                        # TYPESCRIPT: Shared interfaces (Job, Candidate, Assessment, Leaderboard)
    ├── components/
    │   ├── AuthForm.tsx                    # TSX: Employer Sign-In / Sign-Up component
    │   ├── Navbar.tsx                      # TSX: VeltrixHire navigation bar
    │   ├── JobBuilderModal.tsx             # TSX: Create Job modal with 'AI Polish Description' trigger
    │   ├── CandidateDrawer.tsx             # TSX: Slide-over AI critique, integrity log & signed CV download
    │   ├── KanbanBoard.tsx                 # TSX: Candidate pipeline stages (Testing, Shortlisted, Rejected)
    │   ├── CodeSandboxEditor.tsx           # TSX: Distraction-free technical verification code scratchpad
    │   └── UpgradeModal.tsx                # TSX: SaaS Free Pilot vs Pro ($49/mo | BDT 4,999/mo) modal
    └── app/
        ├── layout.tsx                      # TSX: Root Next.js App Router layout & fonts
        ├── page.tsx                        # TSX: High-converting landing page + 'Explore live demo' CTA
        ├── login/
        │   └── page.tsx                    # TSX: Employer authentication page
        ├── assessment/
        │   └── [id]/
        │       └── page.tsx                # TSX: Live 12-minute candidate verification & anti-cheat room
        ├── demo/
        │   └── page.tsx                    # TSX: Pre-seeded Acme Cloud read-only interactive preview
        ├── jobs/
        │   ├── page.tsx                    # TSX: Public open engineering roles directory
        │   └── [id]/
        │       └── page.tsx                # TSX: Public job listing & drag-and-drop PDF upload flow
        └── dashboard/
            ├── layout.tsx                  # TSX: Protected Employer workspace wrapper
            ├── page.tsx                    # TSX: Active jobs overview, analytics & quick links
            ├── analytics/
            │   └── page.tsx                # TSX: Hiring funnel & AI token latency analytics
            ├── team/
            │   └── page.tsx                # TSX: Multi-tenant RBAC team & Calendly settings
            ├── jobs/
            │   ├── new/
            │   │   └── page.tsx            # TSX: Dedicated job pipeline builder page
            │   └── [id]/
            │       └── page.tsx            # TSX: Ranked candidate leaderboard & slide-over inspection
            └── billing/
                └── page.tsx                # TSX: Subscription tiers & usage entitlement management
```

---

## Quick Local Setup

### 1. Cloud Setup (Supabase + Gemini)
1. Create a Supabase project, open **SQL Editor**, and run [`supabase/schema.sql`](./supabase/schema.sql).
2. Copy your Project URL, Publishable/Anon Key, and Service Role Key (**Project Settings → API**).
3. Create a Gemini API key at [Google AI Studio](https://aistudio.google.com/).

### 2. Backend (`/backend`)
```bash
cd backend
cp .env.example .env
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
Run automated tests:
```bash
cd backend
pytest -v
```

### 3. Frontend (`/frontend`)
```bash
cd frontend
cp .env.local.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000` (or jump straight into `http://localhost:3000/demo` for the pre-seeded interactive demo). When `NEXT_PUBLIC_API_URL` is omitted, the frontend automatically serves the integrated `/api/v1/*` Next.js API routes.

---

## Cloud Deployment (Render + Vercel)

1. **Backend on Render**: Connect this repo using [`render.yaml`](./render.yaml) (Root Directory: `backend`, Docker runtime) and set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `FRONTEND_ORIGIN`, and `APP_PUBLIC_URL`.
2. **Frontend on Vercel**: Import this repo with Root Directory `frontend`, set `NEXT_PUBLIC_API_URL` to your live Render URL plus `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and deploy.
3. **(Optional) Seed Demo Data in Supabase**:
   ```bash
   cd backend
   python seed_demo.py
   ```
