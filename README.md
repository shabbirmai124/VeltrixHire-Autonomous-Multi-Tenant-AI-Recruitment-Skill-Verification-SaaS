# VeltrixHire

**Technical recruiting and skill verification for engineering teams**

[![CI on main](https://github.com/shabbirmai124/VeltrixHire-Autonomous-Multi-Tenant-AI-Recruitment-Skill-Verification-SaaS/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/shabbirmai124/VeltrixHire-Autonomous-Multi-Tenant-AI-Recruitment-Skill-Verification-SaaS/actions/workflows/ci.yml)
[![Proprietary license](https://img.shields.io/badge/License-Proprietary-1d4ed8)](./LICENSE)

VeltrixHire helps hiring teams decide who to interview. Publish a role, collect resumes, and give applicants three timed problems based on their experience. Reviewers can compare candidates side by side and read the answers behind each score.

[Product tour](#product-tour) · [Run locally](#run-locally) · [Scoring](#how-scoring-works) · [Architecture](#architecture) · [Testing](#testing) · [Deployment guide](./docs/operations.md)

![VeltrixHire homepage with a sample backend engineer’s resume match, technical test and final score](./readme-images/overview-current.png)

## Product tour

The screenshots below show **Acme Cloud Systems**, a fictional workspace with three engineering roles and 14 applicants. The integrated demo runs without external accounts or AI credentials.

### Compare candidates for the same role

Open `/demo`, choose **Senior Backend & AI Engineer**, and select **Arif Hasan** and **Nadia Rahman**. Choose **Compare** to see how their strengths, experience, and test feedback differ. You can compare up to three applicants at a time.

![Two candidates compared side by side across scores, experience, skills, gaps and test feedback](./readme-images/comparison-current.png)

**What to look for** — Arif’s report highlights high-throughput services. Nadia’s highlights document processing and retrieval. Open either name in the ranked table to check the actual questions and answers before deciding which experience matters most for the role.

<details>
<summary><strong>View the ranked table, individual report and Kanban board</strong></summary>

#### Ranked table

Search by name or skill, narrow the results by stage, and select candidates to compare. An unfinished assessment shows **Pending** in the table.

![Ranked table with two applicants selected for comparison](./readme-images/leaderboard-current.png)

#### Candidate report

Inspect the resume evidence, skills to explore and question-level feedback. Signed-in reviewers can add notes in the employer workspace.

![Arif Hasan’s report showing resume evidence and the technical assessment transcript](./readme-images/report-current.png)

#### Hiring pipeline

The demo board is read-only. In the employer workspace, move candidates through Applied, Testing, Completed, Shortlisted and Rejected.

![Five-column Kanban board for a backend engineering role](./readme-images/kanban-current.png)

</details>

### Find a role and apply

Applicants can search by skill, company, location and experience level. Each role shows its required skills, salary when available, resume threshold and test duration. **Save role** stores only the role ID in the current browser. No account is required to apply.

![Public job board showing three engineering roles, one bookmark and search filters](./readme-images/roles-current.png)

<details>
<summary><strong>View the mobile job board, application form and timed assessment</strong></summary>

#### Saved roles on mobile

Select **Saved** to return to bookmarked openings on the same browser.

<img src="./readme-images/mobile-jobs-current.png" width="310" alt="Mobile job board with one saved role and search controls">

#### Resume submission

Upload a text-readable PDF or DOCX file up to 5 MB. The application returns matched strengths and gaps. Applicants who meet the role’s threshold can open the assessment.

![Backend role description and application form with a resume upload field](./readme-images/application-current.png)

#### Technical assessment

The timer starts when the applicant chooses **Begin**. Refreshing the page does not restart it. The room includes a code editor and records focus changes and large paste events for review.

![Timed assessment for a distributed systems role with three engineering scenarios](./readme-images/assessment-current.png)

</details>

### Manage a hiring workspace

| Task | Where to go | What the team can do |
| --- | --- | --- |
| Publish a role | `/dashboard` | Configure requirements, copy the application link and pause hiring. |
| Review applicants | `/dashboard/candidates` | Search across roles, filter by stage or score and update several applications together. |
| Track the funnel | `/dashboard/analytics` | Review completions, score distributions and conversion by role. |
| Manage access | `/dashboard/team` | Manage owner, recruiter and reviewer access and configure scheduling. |
| Review changes | `/dashboard/audit` | Filter workspace events and export a CSV. |
| Manage a plan | `/dashboard/billing` | Check usage, subscribe with Stripe, manage invoices or request local activation. |

<details>
<summary><strong>View the workspace, talent pool and analytics</strong></summary>

![Employer workspace with three active pipelines and public application links](./readme-images/workspace-current.png)

![Talent pool with cross-role search, score filters and bulk selection](./readme-images/candidates-current.png)

![Hiring analytics with the score distribution and conversion funnel](./readme-images/analytics-current.png)

</details>

<details>
<summary><strong>View team settings, audit history and billing</strong></summary>

![Team permissions and interview scheduling settings](./readme-images/team-current.png)

![Workspace audit history with actor, action, date and CSV export](./readme-images/audit-current.png)

The pricing page offers a **Free Pilot** with one active role and 15 screenings. **Veltrix Pro** is listed at **USD 49/month** or **BDT 4,999/month**. Local activation requests support bKash, Nagad and bank transfer. An owner can start a recurring USD subscription in Stripe Checkout and manage it through the customer portal. Signed webhooks reconcile access with the current subscription and paid invoice. Bangladesh payment requests require manual review.

**Before taking payments**, follow the [production setup and verification guide](./docs/production.md). Run `npm run check:production` with deployment secrets to check provider configuration. The demo cannot collect payments.

![Billing dashboard showing usage, global pricing and Bangladesh payment options](./readme-images/billing-current.png)

</details>

## Run locally

For authorized developers evaluating the project under the [license](./LICENSE). Use Node.js 22 or later, npm 10 or later, and Python 3.11 or 3.12 for local Python checks.

```bash
git clone https://github.com/shabbirmai124/VeltrixHire-Autonomous-Multi-Tenant-AI-Recruitment-Skill-Verification-SaaS.git VeltrixHire
cd VeltrixHire
npm install
npm run dev
```

| Local page | Try it |
| --- | --- |
| [Homepage](http://localhost:3000/) | Switch sample scorecards, open a report and adjust the scoring simulator. |
| [Interactive demo](http://localhost:3000/demo) | Compare applicants without signing in. |
| [Open roles](http://localhost:3000/jobs) | Search for Python, save a role and reload the page. |
| [Employer sign-in](http://localhost:3000/login) | Select **Enter Seeded Demo Workspace** to explore the employer tools. |
| [Health check](http://localhost:3000/api/health) | Inspect the runtime mode and available integrations. |

> [!NOTE]
> The default demo uses in-memory data and deterministic scoring when Gemini is unconfigured. Restarting the process can reset changes. Use synthetic resumes for evaluation.

## How scoring works

The recruiter sets a resume threshold of **50–90** and an assessment window of **5–30 minutes**. The defaults are **70** and **12 minutes**.

| Step | Calculation | Example from the simulator |
| --- | --- | --- |
| Resume match | 75% resume rubric + 25% semantic similarity | 0.75 × 86 + 0.25 × 82 = **85** |
| Assessment eligibility | Resume match meets or exceeds the role threshold | 85 ≥ 70 → assessment unlocked |
| Final score | 40% resume match + 60% technical score | 0.40 × 85 + 0.60 × 90 = **88** |

Raise the threshold to **90** in the simulator. The same resume now falls below the threshold, so the test input is disabled and the provisional score is **34**. Only the resume contribution counts at this point.

![Scoring simulator with the four inputs, resume match of 85 and final score of 88](./readme-images/simulator-current.png)

A final score of **80 or higher** can unlock an interview booking link when the employer has configured one. Reviewers should examine the answers and consider context for focus changes or paste events. These signals alone cannot establish misconduct. Hiring decisions belong to the team.

## Architecture

| Layer | Implementation | Responsibility |
| --- | --- | --- |
| [Web application](./frontend) | Next.js 16, React 19, TypeScript, Tailwind CSS 4 | Public job board, employer workspace, assessment room and API routes |
| [Integrated services](./frontend/lib/server) | Node.js and TypeScript | Demo data, sessions, resume parsing, scoring and provider integrations |
| [Optional API service](./backend) | Python, FastAPI, Uvicorn | Separate HTTP service for application, assessment and workspace routes |
| [Database](./supabase/schema.sql) | PostgreSQL, pgvector, Supabase | Schema, row-level security, vector search and private resume storage policies |

The default setup serves the UI and API on port 3000. Setting `PYTHON_BACKEND_URL` forwards local authentication and versioned API requests to FastAPI. See the [operations guide](./docs/operations.md) for separate services, Docker, API routes, credentials and deployment checks.

## Testing

Run these commands from the repository root after installing the frontend dependencies. The Python commands use a POSIX shell.

```bash
python3 -m venv backend/.venv
source backend/.venv/bin/activate
python -m pip install -e "./backend[dev]"
npm test
(cd backend && python -m pytest -v)
npm run typecheck
npm run lint
npm run build
```

[GitHub Actions](./.github/workflows/ci.yml) runs separate frontend and backend jobs. The [verified application build](https://github.com/shabbirmai124/VeltrixHire-Autonomous-Multi-Tenant-AI-Recruitment-Skill-Verification-SaaS/actions/runs/52899951142) passed 34 frontend tests and 8 backend tests. The Python suite runs under both pytest and unittest.

## License and contact

Copyright © 2026 **Md Shabbir Mia**. All rights reserved. The [proprietary license](./LICENSE) requires prior written permission for use, modification, distribution or deployment. See [demo asset credits](./frontend/public/demo/credits.txt) for third-party imagery and icons.

[GitHub profile](https://github.com/shabbirmai124) · [Contact the author about licensing](mailto:shabbirmia520@gmail.com)
