# VELTRIXHIRE — MASTER GOAL & 7-DAY COMPLETION TRACKER

## Ultimate North-Star Goal (NEVER FORGET)
Ship a live, production-grade Multi-Tenant AI Recruitment & Skill-Verification SaaS (`VeltrixHire`) in 7 days that achieves TWO outcomes simultaneously:
1. **Top-1% Engineering Career Proof:** Live interactive cloud URL + hybrid `pgvector`/Gemini architecture + anti-cheat technical grading that proves senior full-stack & AI engineering mastery.
2. **Real B2B Recurring Revenue:** A monetizable SaaS product solving the resume-spam bottleneck for local Dhaka tech teams and global remote startups ($49/mo Global | BDT 4,999/mo Local).

## Anti-Distraction Rules Until Day 7 Launch
- ZERO scope creep: No mobile app, no voice/video calls, no custom chat widgets until Version 1 is live on Vercel + Render.
- Every feature must work end-to-end in the browser before moving to the next day.
- Commit to GitHub after passing each daily gate.

---

## 7-Day Execution & Completion Checklist

### [x] DAY 1: Cloud Foundation & Employer Auth
- [x] Dual-mode auth layer built: Supabase SSR + Auth alongside signed `HttpOnly` local workspace sessions (`scrypt` + HMAC-SHA256)
- [x] Full SQL schema (`employers`, `jobs`, `applications`, `assessments`, `employer_members`, `application_notes`, `billing_requests`, `ai_traces`) + RLS policies in `supabase/schema.sql`
- [x] TypeScript Next.js 16 frontend + integrated `/api/v1/*` handlers running cleanly on Port `3000`
- [x] Employer Sign-Up, Login, Forgot/Reset Password, and `/dashboard` workspace verified

### [x] DAY 2: Employer Job Engine & Public Portal
- [x] "Create Job" form (`/dashboard/jobs/new`) with Gemini "Draft description" (`POST /api/v1/jobs/polish`) working
- [x] Automatic 768-dim L2-normalized vector embedding generated on job creation
- [x] Employer job list with active toggle, applicant counts, and "Copy apply link" working
- [x] Public `/jobs` and `/jobs/[id]` portals verified with filterable role search

### [x] DAY 3: PDF/DOCX Resume Ingestion & Hybrid AI Scoring
- [x] Drag-and-drop PDF/DOCX upload validating 5MB limit and genuine file headers
- [x] Pure TypeScript PDF & DOCX text extraction (`node:zlib`) + scanned-PDF error protection working
- [x] `<untrusted_candidate_cv>` prompt-injection fencing + Gemini structured scoring (`temperature=0.1`, 2-retry exponential backoff) + hybrid vector/rubric `match_score` (`0.75 * rubric + 0.25 * similarity_pct`)
- [x] Automated 70+ Score Gate routing qualified candidates directly to `/assessment/[id]` + duplicate email blocking

### [x] DAY 4: Autonomous Skill Verification & Anti-Cheat Room
- [x] Dynamic 3-question scenario generator tailored to job skills + candidate CV projects (`expected_concepts` stripped from client payloads)
- [x] Server-backed 12-minute countdown timer (`assessment_started_at` + 30s grace window) immune to browser refresh
- [x] Tab-switch counter (`visibilitychange`), `>150` char paste-burst telemetry, and Python/TypeScript sandbox (`syntax_verified` + optional E2B cloud microVM)
- [x] Automated Principal Engineer grader computing `technical_score`, per-question critiques, and `final_score` (`0.40 * match_score + 0.60 * technical_score`)

### [x] DAY 5: Executive Leaderboard, Kanban & SaaS Billing Gate
- [x] Ranked candidate leaderboard (`/dashboard/jobs/[id]`) + 5-stage Kanban pipeline + semantic vector search re-ranking
- [x] Slide-over candidate dossier drawer with 60s signed PDF download, AI strengths/gaps, integrity log, Q&A transcript, reviewer notes, and formula-escaped CSV export
- [x] Free Pilot quota (`1` active job, `15` screenings) + Upgrade Modal + `/dashboard/billing` ($49/mo Stripe & BDT 4,999/mo bKash/Nagad/BEFTN) + `/dashboard/team` RBAC + `/dashboard/analytics` token/latency dashboard

### [x] DAY 6: 1-Click Live Demo Mode & Hardening
- [x] Pre-seeded read-only interactive demo workspace (`Acme Cloud Systems` — 3 roles, 14 screened candidates, live pending assessment)
- [x] "Explore live demo" CTA live on `/` and `/demo` with no login required
- [x] Sliding-window IP rate limiting (`429 Retry-After`) on `/apply`, auth, sandbox, and AI routes + optional Resend email notifications + TypeScript unit/integration test suite + dual-job GitHub Actions CI

### [ ] DAY 7: External Cloud Provisioning & Outreach (User Environment Optional)
- [x] Flagship `README.md` with 10 product & architecture visuals published in `./readme-images/`
- [ ] Optional: Supply live `SUPABASE_URL`, `GEMINI_API_KEY`, `E2B_API_KEY`, `RESEND_API_KEY`, and `STRIPE_PAYMENT_LINK` environment keys for hosted production deployment
- [ ] Record 90-second screen walkthrough and launch founder/CTO pilot outreach

