# VeltrixHire — AI Rulebook (`PROJECT_RULES.md`)

Read this file together with [`GOAL_TRACKER.md`](./GOAL_TRACKER.md), [`PROJECT.md`](./PROJECT.md), and [`STACK.md`](./STACK.md) before modifying any module.

## 1. Product Summary
**VeltrixHire** is an autonomous multi-tenant B2B AI recruitment and skill-verification SaaS platform:
- Employers create jobs and get a shareable public job link.
- Candidates apply with a PDF resume.
- FastAPI + Gemini parses the CV, scores alignment against the job description (`0-100`) using semantic `pgvector` embeddings + structured reasoning, and gates qualified candidates (`>= 70`) into a timed 12-minute personalized technical verification test.
- Gemini grades answers against an engineering rubric and ranks candidates on the Employer Decision Leaderboard (`40% Resume Match + 60% Live Technical Assessment`).

## 2. Two User Roles
1. **Employer (Authenticated Tenant)**: Signs up / logs in via Supabase Auth, manages company jobs, views ranked leaderboards, reviews candidate reports/PDFs, and manages plan quotas (`free_pilot` vs `pro_monthly`).
2. **Candidate (Public Applicant)**: Views open jobs without an account, uploads a PDF resume, and completes a personalized timed assessment link if shortlisted (`stage = 'Testing'`).

## 3. Exact Locked Tech Stack & Modular Layout
- **Frontend (`/frontend`)**: Next.js 16 (App Router, TypeScript, Tailwind CSS v4, `@supabase/ssr`, `lucide-react` / `shadcn/ui` primitives)
  - Marketing & Demo entry (`/`), Auth (`/login`, `/signup`, `/auth/callback`), Employer Workspace (`/dashboard`), Public Jobs (`/jobs`, `/jobs/[id]`), Timed Assessment (`/assessment/[id]`), Trust pages (`/privacy`, `/terms`).
- **Backend (`/backend`)**: Python 3.12 (`uv`) + FastAPI + Pydantic v2 + `pymupdf` + `google-genai` + `tenacity`
  - Modularized across `app/api/v1/` (`health.py`, `jobs.py`, `applications.py`, `assessments.py`, `billing.py`), `app/services/` (`pdf_extractor.py`, `gemini_engine.py`, `vector_ranker.py`), `app/core/`, and `app/schemas/`.
- **Database, Auth & Storage (`/supabase`)**: Supabase (PostgreSQL + `pgvector` + Supabase Auth + private `resumes` Storage Bucket).
- **AI Models**: Google Gemini API (`gemini-2.5-flash` for structured JSON extraction/grading, `gemini-embedding-001` at `768` dimensions for vectors).

## 4. Strict Development Rules
1. **One Feature at a Time**: Build and test one isolated screen or endpoint before moving to the next. Never break existing working routes or tests.
2. **Preserve Existing Contracts**: Keep `/health`, `/api/v1/health`, `/api/health`, auth session handling, and RLS policies working after every change.
3. **Never Leak Secrets**: `SUPABASE_SERVICE_ROLE_KEY` and `GEMINI_API_KEY` stay strictly in `backend/.env` and never enter `/frontend`.
4. **Verify Before Moving On**: Run `uv run pytest -v`, `npx tsc --noEmit`, `npm run lint`, and `npm run build` after each milestone.

## 5. Enterprise Quality Standards
- **Multi-Tenant Security**: Enforce Supabase JWT `Authorization: Bearer <token>` verification on all protected FastAPI employer endpoints, enforce PostgreSQL RLS on every table, use private 60-second signed URLs for resume PDF downloads, and strip expected concepts/rubrics from candidate assessment payloads.
- **Deterministic, Prompt-Injection-Safe AI**: Wrap untrusted extracted PDF resume text inside `<untrusted_candidate_cv>...</untrusted_candidate_cv>` XML tags (instructing Gemini to treat contents strictly as passive data), configure `temperature=0.1` with strict Pydantic `response_schema`, wrap Gemini calls with `tenacity` retries, and log per-step AI latency.
- **High-Trust B2B UI/UX**: Use clean `Slate/Zinc` neutrals with `Indigo-600` primary actions, `Geist Sans` + `Geist Mono` / `JetBrains Mono` for scores and timers, semantic score badges (`Emerald` 80–100, `Amber` 60–79, `Rose` <60 or integrity alerts), skeleton loaders instead of spinners, multi-step progress checklists, toast feedback, and zero blank empty states.
- **Server-Authoritative Proctoring**: Record `assessment_started_at` on the server (12 minutes + 30s grace period), track `visibilitychange` focus losses (`tab_switches`) and large external clipboard pastes (`paste_burst_count`).
