# VeltrixHire — 7-Day Master Operations Checklist

## Day 1: Cloud Infrastructure, Database & Employer Authentication
- [x] Monorepo scaffolded (`/frontend` Next.js 16 + `/backend` FastAPI + `/supabase/schema.sql`)
- [x] `PROJECT_RULES.md`, `PROJECT.md`, `STACK.md`, and `.env` templates generated
- [x] `employers`, `jobs` (`vector(768)`), `applications`, and `assessments` schema + RLS policies ready
- [x] `/`, `/login`, `/signup`, `/dashboard`, and `/api/health` built and verified locally
- [ ] Create Supabase project, enable `vector`, run `supabase/schema.sql`, and grab keys
- [ ] Create Gemini API key in Google AI Studio
- [ ] Fill `backend/.env` and `frontend/.env.local`
- [ ] **Verification Gate**: Sign up as a test company, log out, log back in, and verify your row in `public.employers` (`plan_tier = 'free_pilot'`, `max_screenings = 15`)
- [ ] **Git Checkpoint**: `Day 1: Auth, DB schema, and workspace shell complete`

## Day 2: Employer Job Pipeline & Public Apply Portal
- [ ] Build `POST /api/v1/jobs/polish` ("AI Write Description" from 3 bullets via Gemini)
- [ ] Build `POST /api/v1/jobs` generating 768-dim `job_embedding` and persisting to Supabase
- [ ] Build Create Job UI inside `/dashboard` + Employer Job List (active toggle, applicant counts, copy apply link)
- [ ] Build public SEO-friendly `/jobs/[id]` page (company header, skill badges, description, Apply Now)
- [ ] **Verification Gate**: Publish a job via AI Write Description, confirm `job_embedding` in Supabase, inspect `/jobs/[id]` in Incognito on desktop + mobile
- [ ] **Git Checkpoint**: `Day 2: Job creation, vector embeddings, and public job portal`

## Day 3: Automated PDF Resume Ingestion & Explainable AI Ranking
- [ ] Build `POST /api/v1/jobs/{job_id}/apply` (PDF <= 5MB validation, upload to `resumes` bucket, `pymupdf` text extraction, scanned-PDF rejection)
- [ ] Extract structured profile + `matched_strengths` (3) + `missing_gaps` (2) + `rubric_score` via Gemini Structured Outputs
- [ ] Compute hybrid `match_score = 0.25 * semantic_similarity_pct + 0.75 * rubric_score`
- [ ] Wire drag-and-drop PDF uploader on `/jobs/[id]` with step-by-step progress + duplicate email guard
- [ ] Gatekeeper rule: `match_score >= 70` unlocks `/assessment/[application_id]`; `< 70` shows confirmation
- [ ] **Verification Gate**: Test strong CV (`>= 70`), unrelated CV (`< 70`), and duplicate email rejection
- [ ] **Git Checkpoint**: `Day 3: PDF ingestion, vector matching, and automated screening gate`

## Day 4: Autonomous Skill-Verification & Anti-Cheat Engine
- [ ] Generate 3 dynamic scenario/debugging questions combining job skills + candidate CV projects (never leak grading rubric to frontend)
- [ ] Build grading endpoint (`technical_score` 0–100, `grading_feedback`, `final_score = 0.4 * match_score + 0.6 * technical_score`)
- [ ] Build `/assessment/[application_id]` (intro lobby, server-synced 12-min timer via `assessment_started_at`, `visibilitychange` warning + `tab_switches`, `paste_burst_count`, auto-submit at `00:00`)
- [ ] **Verification Gate**: Refresh mid-test (timer preserves elapsed time), switch tabs twice, submit 3 answers, verify scores + `tab_switches = 2` in Supabase
- [ ] **Git Checkpoint**: `Day 4: Live personalized AI technical assessment and anti-cheat proctoring`

## Day 5: Executive Recruiter Leaderboard & B2B Monetization
- [ ] Build `/dashboard/jobs/[id]` summary metrics + leaderboard sorted by `final_score` descending
- [ ] Build slide-over inspection drawer (Download Original PDF, Strengths/Gaps, Integrity Badge, Q&A Transcript + Critique, Shortlist / Book Interview / Reject)
- [ ] Enforce SaaS quotas (`free_pilot`: 1 active job, 15 `max_screenings`; `pro_monthly`: unlimited) + sidebar progress bar + `/dashboard/billing` (Stripe global + bKash/Bank Bangladesh request)
- [ ] **Verification Gate**: Inspect candidate drawer, download PDF, shortlist candidate, and trigger quota upgrade modal when `max_screenings` limit is reached
- [ ] **Git Checkpoint**: `Day 5: Recruiter leaderboard, explainability drawer, and SaaS billing gates`

## Day 6: Security Hardening, Demo Mode & Edge-Case Polish
- [ ] Create seed script populating read-only Demo Company (`Acme Cloud Systems`, 2 roles, 10 graded candidates scoring 42–94)
- [ ] Add `"Explore Live Interactive Demo (No Signup)"` button on `/`
- [ ] Add IP rate limiting on `/apply` and AI routes, polished 0-applicant empty states, mobile audit, and `backend/Dockerfile`
- [ ] **Verification Gate**: Open Live Demo without signing in; verify read-only protection and mobile layouts
- [ ] **Git Checkpoint**: `Day 6: Interactive read-only demo workspace, rate limiting, and Dockerization`

## Day 7: Cloud Launch, Proof Packaging & Client/Career Outreach
- [ ] Deploy `/backend` to Render/Railway and verify `/health`
- [ ] Deploy `/frontend` to Vercel (`NEXT_PUBLIC_API_URL` pointed to live backend), seed Demo Mode, and run 1 full live PDF application
- [ ] Upgrade `README.md` into a Principal Engineering case study (Mermaid diagram, hybrid RAG justification, latency/cost notes) + record 90s demo video
- [ ] Launch Track A (CV + LinkedIn Featured) and Track B (15 founder/CTO pilot pitches)
