# VeltrixHire

**Autonomous Multi-Tenant AI Recruitment & Skill-Verification SaaS**

VeltrixHire eliminates manual keyword resume filtering by combining deterministic PDF ingestion, `768`-dimension semantic `pgvector` retrieval, prompt-injection-hardened Gemini Structured Outputs, and a server-proctored 12-minute technical verification engine.

---

## System Architecture

```mermaid
flowchart LR
    C[Candidate Browser] -->|PDF Upload <=5MB| FE[Next.js 16 App Router]
    E[Employer Browser] -->|Supabase Auth JWT| FE
    FE -->|REST + Bearer JWT| API[FastAPI Python 3.12]
    API -->|PyMuPDF + XML Fence| GEM[Gemini 2.5 Flash & Embedding 001]
    API -->|Service Role + Vector Ops| DB[(Supabase PostgreSQL + pgvector + RLS)]
    API -->|Private PDF Signed URLs 60s| ST[(Supabase Storage: resumes)]
```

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
- **Sanitized Candidate Tests**: `expected_concepts` and grading rubrics are stored server-side in PostgreSQL and stripped from candidate-facing assessment payloads.

### 3. Server-Authoritative Anti-Cheat Telemetry
- `assessment_started_at` is locked in PostgreSQL on `/start` (`720s` clock + `30s` grace) so browser refreshes cannot reset remaining time.
- Browser `visibilitychange` focus losses (`tab_switches`) and `onPaste` bursts `> 150` chars (`paste_burst_count`) flow into the employer integrity badge.

---

## Repository Structure

```text
VeltrixHire/
├── PROJECT_RULES.md          # Locked language, security & UI/UX conventions
├── GOAL_TRACKER.md           # 7-Day master execution tracker
├── supabase/schema.sql       # PostgreSQL + pgvector + RLS + Storage SQL
├── render.yaml               # Render Docker deployment blueprint
├── .github/workflows/ci.yml  # GitHub Actions CI (pytest + tsc + eslint + build)
├── backend/                  # FastAPI + uv (Python 3.12) + google-genai + pymupdf
│   ├── app/api/v1/           # jobs, applications, assessments, billing, demo, health
│   ├── app/core/             # config, JWT auth, sliding-window IP rate limiter
│   ├── app/schemas/          # strict Pydantic v2 request/response/AI contracts
│   ├── app/services/         # pdf_extractor, vector_ranker, gemini_engine, demo_data
│   ├── scripts/seed_demo.py  # Acme Cloud Systems demo seeder (2 jobs, 10 candidates)
│   ├── tests/                # Offline pytest suite covering security, quotas, PDF & grading
│   └── Dockerfile
└── frontend/                 # Next.js 16 (App Router, TypeScript, Tailwind CSS v4, @supabase/ssr)
```

---

## Quick Local Setup

### 1. Cloud Setup (Supabase + Gemini)
1. Create a Supabase project, open **SQL Editor**, and run [`supabase/schema.sql`](./supabase/schema.sql).
2. Copy your Project URL, Publishable/Anon Key, and Service Role Key (**Project Settings → API**).
3. Create a Gemini API key at [Google AI Studio](https://aistudio.google.com/).

### 2. Backend (`/backend`)
```powershell
cd backend
copy .env.example .env
uv sync
uv run uvicorn app.main:app --reload --port 8000
```
Run automated tests:
```powershell
cd backend
uv run pytest -v
```

### 3. Frontend (`/frontend`)
```powershell
cd frontend
copy .env.local.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000` (or jump straight into `http://localhost:3000/demo` for the pre-seeded interactive demo).

---

## Cloud Deployment (Render + Vercel)

1. **Backend on Render**: Connect this repo using [`render.yaml`](./render.yaml) (Root Directory: `backend`, Docker runtime) and set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `FRONTEND_ORIGIN`, and `APP_PUBLIC_URL`.
2. **Frontend on Vercel**: Import this repo with Root Directory `frontend`, set `NEXT_PUBLIC_API_URL` to your live Render URL plus `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and deploy.
3. **(Optional) Seed Demo Data in Supabase**:
   ```powershell
   cd backend
   uv run python -m scripts.seed_demo
   ```
