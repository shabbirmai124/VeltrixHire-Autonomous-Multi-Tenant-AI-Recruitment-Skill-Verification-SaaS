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
- [x] Build `POST /api/v1/jobs/polish` ("Draft description" from rough bullets via Gemini)
- [x] Build `POST /api/v1/jobs` generating 768-dim `job_embedding` and persisting to memory/Supabase
- [x] Build Create Job UI (`/dashboard/jobs/new`) + Employer Job List (active toggle, applicant counts, copy apply link)
- [x] Build public SEO-friendly `/jobs` and `/jobs/[id]` pages (company header, skill badges, description, Apply Now)

## Day 3: Automated PDF/DOCX Resume Ingestion & Explainable AI Ranking
- [x] Build `POST /api/v1/jobs/{job_id}/apply` (PDF/DOCX <= 5MB validation, magic byte checks, scanned-PDF rejection)
- [x] Extract structured profile + `matched_strengths` (3) + `missing_gaps` (2) + `rubric_score` via Gemini Structured Outputs with `<untrusted_candidate_cv>` isolation
- [x] Compute hybrid `match_score = 0.25 * semantic_similarity_pct + 0.75 * rubric_score`
- [x] Wire drag-and-drop uploader on `/jobs/[id]` with step-by-step progress + duplicate email guard
- [x] Gatekeeper rule: `match_score >= 70` unlocks `/assessment/[id]`; `< 70` shows confirmation

## Day 4: Autonomous Skill-Verification & Anti-Cheat Engine
- [x] Generate 3 dynamic scenario/debugging questions combining job skills + candidate CV projects (never leak grading rubric to frontend)
- [x] Build grading endpoint (`technical_score` 0–100, `grading_feedback`, `final_score = 0.4 * match_score + 0.6 * technical_score`)
- [x] Build `/assessment/[id]` (intro lobby, server-synced 12-min timer via `assessment_started_at`, `visibilitychange` warning + `tab_switches`, `paste_burst_count`, Python/TS code sandbox, auto-submit at `00:00`)

## Day 5: Executive Recruiter Leaderboard & B2B Monetization
- [x] Build `/dashboard/jobs/[id]` summary metrics + leaderboard sorted by `final_score` descending + 5-stage Kanban view + semantic vector search
- [x] Build slide-over inspection drawer (60s Signed PDF URL, Strengths/Gaps, Integrity Badge, Q&A Transcript + Critique, Reviewer Notes, Shortlist / Book Interview / Reject)
- [x] Enforce SaaS quotas (`free_pilot`: 1 active job, 15 `max_screenings`; `pro_monthly`: unlimited) + quota bar + `/dashboard/billing` (Stripe global + bKash/Nagad/Bank Bangladesh request)

## Day 6: Security Hardening, Demo Mode & Edge-Case Polish
- [x] Seed read-only Demo Workspace (`Acme Cloud Systems`, 3 roles, 14 candidates, live pending assessment room)
- [x] Add `"Explore live demo"` CTA on `/` and full `/demo` preview
- [x] Add sliding-window IP rate limiting on `/apply`, auth, sandbox, and AI routes, optional Resend email alerts, empty states, and TypeScript test suite (`npm test`)

## Day 7: Cloud Launch, Proof Packaging & Client/Career Outreach
- [x] Upgrade `README.md` into a Principal Engineering case study with 10 architecture & product visuals in `readme-images/`
- [ ] Optional: Configure production `.env` secrets (`SUPABASE_*`, `GEMINI_API_KEY`, `RESEND_API_KEY`, `E2B_API_KEY`, `STRIPE_PAYMENT_LINK`) when deploying externally
- [ ] Launch Track A (CV + LinkedIn Featured) and Track B (founder/CTO pilot pitches)
