# VeltrixHire — Autonomous Multi-Tenant AI Recruitment & Skill-Verification Engine

## 1. Product Vision
**VeltrixHire** is a B2B SaaS platform that replaces manual keyword-based resume screening with an end-to-end autonomous pipeline:

1. **Employer Job Creation**: Employers define a role, department, experience level, required skills, and description (with optional AI Polish); VeltrixHire embeds the job specification into `pgvector` and generates a public shareable job link.
2. **Candidate PDF Application**: Candidates apply on a public `/jobs/[id]` page without creating an account by uploading a PDF resume (max 5MB).
3. **Structured Resume Parsing & Explainable Matching**: FastAPI stores the PDF in Supabase Storage (`resumes` bucket), extracts raw text via PyMuPDF (`fitz`), converts it into strict Pydantic JSON via Gemini Structured Outputs, computes `pgvector` cosine similarity + an Initial Match Score (`0–100`) with 3 Green Flags and 2 Red Flags, and routes candidates scoring `>= 70` to the Skill Verification Lobby.
4. **Autonomous Technical Verification Agent**: Qualified candidates receive 3 dynamic scenario/debugging questions combining the job's required skills and projects on their own CV, completed inside a 12-minute server-backed countdown room with tab-switch and paste-burst telemetry.
5. **Engineering Rubric Grading**: Gemini scores each written answer (`0–100`), computes `Final Veltrix Score = 0.4 * match_score + 0.6 * technical_score`, and saves full evaluations to `assessments`.
6. **Employer Decision Leaderboard & SaaS Gate**: Authenticated employers inspect ranked leaderboards, review slide-over transcripts and integrity badges, download original PDFs, shortlist candidates, and upgrade from `Free Pilot` (1 active job, up to 15 AI screenings) to `Veltrix Pro`.

---

## 2. Architecture & Four Core Tables

```text
[Next.js 16 App Router UI]  <--- Supabase Auth + SSR --->  [Supabase Postgres + pgvector + Storage]
          |                                                               ^
          | REST / JSON + Bearer JWT                                      | Service Role / Vector RPC
          v                                                               |
[FastAPI Async Backend (Python 3.12)]  <--- Structured Outputs / Embeddings ---> [Google Gemini API]
```

### Four Core Tables (`supabase/schema.sql`)
1. `employers` — Employer accounts (`company_name`, `email`, `plan_tier`: `free_pilot | pro_monthly`, `max_screenings`, `screenings_used`)
2. `jobs` — Job postings (`title`, `department`, `experience_level`, `location`, `salary_range`, `required_skills`, `job_embedding vector(768)`, `is_active`)
3. `applications` — Candidate CVs & matching (`candidate_name`, `candidate_email`, `linkedin_github_url`, `resume_storage_path`, `extracted_profile`, `rubric_score`, `match_score`, `matched_strengths`, `missing_gaps`, `final_score`, `stage`: `Applied | Testing | Shortlisted | Rejected`)
4. `assessments` — Technical verification (`questions`, `answers`, `question_evaluations`, `assessment_started_at`, `submitted_at`, `time_limit_seconds = 720`, `tab_switches`, `paste_burst_count`, `technical_score`, `grading_feedback`, `status`)

---

## 3. 7-Day Execution Roadmap

### Phase 0 & 1 — Foundation, 4-Table Schema & Employer Auth (Day 1)
- [x] Context-lock `PROJECT_RULES.md`, `PROJECT.md`, and `STACK.md`
- [x] Author 4-table PostgreSQL + `pgvector` (`vector(768)`) + RLS schema (`supabase/schema.sql`)
- [x] Scaffold `/backend` with FastAPI, Pydantic v2 settings, `uv` Python 3.12 env, and `/health` + `/api/v1/health`
- [x] Scaffold `/frontend` with Next.js 16 App Router, TypeScript, Tailwind CSS v4, `@supabase/ssr`, `/api/health`, `/login`, `/signup`, and `/dashboard`
- [ ] Run `supabase/schema.sql` in Supabase and verify Employer Sign-Up → `"Welcome to VeltrixHire"` dashboard → Sign-Out

### Phase 2 — Employer Job Creation Engine (Day 2)
- Build `POST /api/v1/jobs` and `POST /api/v1/jobs/polish` (AI Polish 3 bullet points into a full description).
- Automatically generate `job_embedding` (`gemini-embedding-001`, 768 dims) upon publishing.
- Build `/dashboard/jobs/new` and public `/jobs/[id]` view.

### Phase 3 — PDF Resume Parsing & Explainable Matching (Day 3)
- Build `POST /api/v1/jobs/{job_id}/apply` accepting PDFs (`<= 5MB`), uploading to `resumes` bucket, extracting text via `pymupdf` (rejecting scanned/empty PDFs politely).
- Extract structured profile + score `0–100` with 3 Green Flags & 2 Red Flags.
- Gatekeeper: `match_score >= 70` transitions `stage` to `'Testing'` and opens the Skill Verification Lobby.

### Phase 4 — Autonomous Skill-Verification Agent (Day 4)
- Generate 3 personalized scenario/debugging questions referencing job skills and CV projects.
- Build `/assessment/[application_id]` with server-backed 12-minute timer (`assessments.started_at`), `visibilitychange` tab-switch tracking, paste-burst detection, and auto-submit on zero.
- Grade answers (`technical_score`) and compute `final_veltrix_score = 0.4 * match_score + 0.6 * technical_score`.

### Phase 5 — Employer Decision Leaderboard & SaaS Gate (Day 5)
- Ranked talent leaderboard sorted by `final_veltrix_score` with integrity badges and slide-over transcript drawer.
- Enforce `free_pilot` quota (1 active job / 15 AI screenings) vs `pro` tier + billing upgrade modal.

### Phase 6 — Edge-Case Hardening & QA (Day 6)
- Multi-step loading indicators, duplicate email protection per job, API rate limiting, and mobile/empty-state polish.

### Phase 7 — Deployment, Live Demo Mode & Launch (Day 7)
- Deploy `/frontend` to Vercel and `/backend` to Render/Railway.
- Add "View Live Interactive Demo" read-only seeded workspace (3 jobs, 12 graded candidates).
