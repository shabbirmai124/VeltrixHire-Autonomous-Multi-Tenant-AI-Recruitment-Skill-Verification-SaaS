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

### [ ] DAY 1: Cloud Foundation & Employer Auth
- [ ] Supabase project created (`vector` extension enabled + `resumes` storage bucket created)
- [ ] Gemini API key generated from Google AI Studio
- [ ] `/frontend` (Next.js) and `/backend` (FastAPI) running locally with `.env` keys connected *(code scaffolded & verified locally; waiting on `.env` keys)*
- [ ] All 4 core database tables (`employers`, `jobs`, `applications`, `assessments`) live in Supabase *(SQL ready in `supabase/schema.sql`)*
- [ ] Employer Sign-Up, Login, and `/dashboard` shell verified working *(UI/SSR auth routes built; waiting on live Supabase test)*

### [ ] DAY 2: Employer Job Engine & Public Portal
- [ ] "Create Job" form with Gemini "AI Write Description" helper working
- [ ] Automatic 768-dim vector embedding saved on job creation
- [ ] Employer job list with "Copy Candidate Link" button working
- [ ] Public `/jobs/[id]` page verified in an Incognito browser window

### [ ] DAY 3: PDF Resume Ingestion & Hybrid AI Scoring
- [ ] Drag-and-drop PDF upload saving raw CVs to Supabase Storage
- [ ] PyMuPDF text extraction + blank/scanned PDF error protection working
- [ ] Structured JSON extraction (skills, experience, 3 strengths, 2 gaps) + hybrid vector/rubric `match_score` working
- [ ] Automated 70+ Score Gate routing top candidates directly to the test lobby (and blocking duplicate emails)

### [ ] DAY 4: Autonomous Skill Verification & Anti-Cheat Room
- [ ] Dynamic 3-question scenario generator tailored to job skills + candidate CV claims
- [ ] Server-backed 12-minute countdown timer (`assessment_started_at`) immune to browser refresh
- [ ] Tab-switch counter (`visibilitychange`) and copy-paste detection active
- [ ] AI Principal Engineer Grader computing `technical_score`, critique, and `final_score` (40% CV + 60% Live Test)

### [ ] DAY 5: Executive Leaderboard & SaaS Billing Gate
- [ ] Ranked candidate leaderboard sorted by `final_score` descending
- [ ] Slide-over candidate drawer showing PDF download, AI strengths/gaps, integrity log, and full Q&A critique
- [ ] Free Pilot quota (1 active job, 15 AI screenings) + Upgrade Modal ($49/mo Stripe & BDT 4,999/mo local option)

### [ ] DAY 6: 1-Click Live Demo Mode & Hardening
- [ ] Database seed script generating "Acme Cloud Systems" with 2 realistic tech jobs and 10 graded candidates
- [ ] "Explore Live Interactive Demo (No Signup)" button live on the `/` landing page
- [ ] API rate limiting, mobile responsiveness, and backend `Dockerfile` verified

### [ ] DAY 7: Production Deployment & Dual-Track Launch (100% DONE)
- [ ] Backend deployed live on Render/Railway (`https://.../health` returning OK)
- [ ] Frontend deployed live on Vercel (`https://...` connected to production backend)
- [ ] Flagship Principal-level `README.md` with architecture diagram published on GitHub
- [ ] 90-second screen walkthrough video recorded and pinned to LinkedIn & CV
- [ ] 15 pilot invitations sent to hiring startup founders / CTOs / HR managers
