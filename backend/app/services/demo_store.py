from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

from app.services.vector_service import deterministic_embedding

DEMO_COMPANY_NAME = "Acme Cloud Systems"
DEMO_EMPLOYER_ID = "00000000-0000-4000-8000-000000000001"
DEMO_JOB_BACKEND_ID = "11111111-1111-4111-8111-111111111101"
DEMO_JOB_FULLSTACK_ID = "11111111-1111-4111-8111-111111111102"


def _ts(hours_ago: int) -> str:
    return (datetime.now(timezone.utc) - timedelta(hours=hours_ago)).isoformat()


def _make_summary(candidates: list[dict[str, Any]]) -> dict[str, Any]:
    passed = sum(1 for c in candidates if float(c.get("match_score", 0)) >= 70.0)
    completed = sum(1 for c in candidates if c.get("assessment_status") == "graded")
    shortlisted = sum(1 for c in candidates if c.get("stage") == "Shortlisted")
    avg_final = (
        round(sum(float(c.get("final_score", 0)) for c in candidates) / len(candidates), 1)
        if candidates
        else 0.0
    )
    return {
        "total_applied": len(candidates),
        "passed_cv_gate": passed,
        "completed_verification": completed,
        "shortlisted_count": shortlisted,
        "avg_final_score": avg_final,
    }


def build_demo_workspace() -> dict[str, Any]:
    backend_candidates: list[dict[str, Any]] = [
        {
            "id": "22222222-2222-4222-8222-222222222201",
            "candidate_name": "Arif Hasan",
            "candidate_email": "arif.hasan@example.dev",
            "linkedin_github_url": "https://github.com/arif-hasan-dev",
            "years_of_experience": 5.5,
            "strongest_project": "Built multi-region FastAPI event ingestion pipeline handling 18k req/s with PostgreSQL + pgvector.",
            "education": "B.Sc. in Computer Science, BUET",
            "extracted_skills": ["Python", "FastAPI", "PostgreSQL", "pgvector", "Redis", "Docker", "Gemini API"],
            "semantic_similarity": 91.4,
            "rubric_score": 93.0,
            "match_score": 92.6,
            "technical_score": 95.0,
            "final_score": 94.0,
            "matched_strengths": [
                "5+ years shipping high-throughput async FastAPI microservices",
                "Production pgvector HNSW indexing and hybrid ranking experience",
                "Clear idempotency and distributed locking design in past payment API",
            ],
            "missing_gaps": [
                "Limited Terraform multi-cloud IAM automation exposure",
                "No direct Kubernetes operator authoring listed",
            ],
            "ai_reasoning_summary": "Strong systems depth across async Python and pgvector retrieval; live test confirmed production failure-mode mastery.",
            "ai_latency_ms": 2140,
            "stage": "Shortlisted",
            "has_resume_pdf": False,
            "assessment_status": "graded",
            "tab_switches": 0,
            "paste_burst_count": 0,
            "overtime_flagged": False,
            "time_taken_seconds": 582,
            "grading_feedback": "Exceptional architectural precision on idempotency keys, pgvector index tuning, and LLM timeout fallbacks.",
            "question_evaluations": [
                {
                    "question_id": 1,
                    "question": "On your CV you scaled an async FastAPI ingestion service—how would you prevent duplicate LLM charges when webhook retries arrive concurrently?",
                    "answer": "Use an idempotency key derived from payload hash stored in PostgreSQL with a unique partial index, acquire an advisory or row lock before dispatch, and commit state transitions inside one transaction boundary.",
                    "score": 96.0,
                    "critique": "Pinpointed database-backed idempotency, transactional state transitions, and concurrent retry handling.",
                },
                {
                    "question_id": 2,
                    "question": "Why can pgvector IVFFlat or HNSW recall drop after filtering by employer_id, and how do you mitigate it?",
                    "answer": "Post-filtering narrows candidate lists after ANN search; mitigate via iterative index scans (pgvector 0.8+), over-fetching top_k, or partial/partitioned HNSW per high-volume tenant.",
                    "score": 95.0,
                    "critique": "Accurately diagnosed post-filter recall collapse and listed modern pgvector mitigation patterns.",
                },
                {
                    "question_id": 3,
                    "question": "How do you defend a structured CV scorer against invisible prompt-injection payloads hidden inside PDF text?",
                    "answer": "Isolate untrusted text in XML delimiters, enforce temperature<=0.1 with strict Pydantic response_schema, instruct the model to treat tags as passive data, and validate ranges server-side.",
                    "score": 94.0,
                    "critique": "Complete defense-in-depth covering delimiter isolation, schema validation, and deterministic temperature.",
                },
            ],
            "created_at": _ts(28),
        },
        {
            "id": "22222222-2222-4222-8222-222222222202",
            "candidate_name": "Nadia Rahman",
            "candidate_email": "nadia.rahman@example.dev",
            "linkedin_github_url": "https://linkedin.com/in/nadia-rahman-eng",
            "years_of_experience": 4.0,
            "strongest_project": "Architected multi-tenant SaaS billing and RBAC authorization layer in FastAPI + Supabase RLS.",
            "education": "B.Sc. in Software Engineering, University of Dhaka",
            "extracted_skills": ["Python", "FastAPI", "Supabase", "PostgreSQL", "RLS", "Pydantic", "Redis"],
            "semantic_similarity": 86.2,
            "rubric_score": 88.5,
            "match_score": 87.9,
            "technical_score": 88.0,
            "final_score": 88.0,
            "matched_strengths": [
                "Deep hands-on PostgreSQL Row-Level Security multi-tenant isolation",
                "Clean Pydantic v2 schema modeling and async API design",
            ],
            "missing_gaps": ["Lighter experience with vector quantization tuning"],
            "ai_reasoning_summary": "Strong multi-tenant backend engineering profile with solid live architectural reasoning.",
            "ai_latency_ms": 1960,
            "stage": "Shortlisted",
            "has_resume_pdf": False,
            "assessment_status": "graded",
            "tab_switches": 0,
            "paste_burst_count": 0,
            "overtime_flagged": False,
            "time_taken_seconds": 640,
            "grading_feedback": "Very clean multi-tenant security awareness and solid database optimization instincts.",
            "question_evaluations": [
                {
                    "question_id": 1,
                    "question": "How do you guarantee employer A can never download employer B's candidate PDF via signed URLs?",
                    "answer": "Keep storage bucket private, store object key tied to job_id -> employer_id, verify JWT user.id == job.employer_id on backend, and generate 60-second short-lived signed URLs.",
                    "score": 91.0,
                    "critique": "Exact zero-trust ownership verification pattern.",
                },
                {
                    "question_id": 2,
                    "question": "How do you avoid blocking the FastAPI event loop during synchronous PDF parsing?",
                    "answer": "Offload CPU-bound PyMuPDF extraction to anyio/Starlette threadpool workers or a bounded process pool with request size caps.",
                    "score": 87.0,
                    "critique": "Correctly identified event-loop starvation and threadpool offloading.",
                },
                {
                    "question_id": 3,
                    "question": "How should backend retries behave when Gemini returns HTTP 429 rate-limit errors?",
                    "answer": "Use bounded exponential backoff with jitter via tenacity and fail gracefully without corrupting database transaction state.",
                    "score": 86.0,
                    "critique": "Solid resilience instincts with jittered backoff.",
                },
            ],
            "created_at": _ts(24),
        },
        {
            "id": "22222222-2222-4222-8222-222222222203",
            "candidate_name": "Tanvir Ahmed",
            "candidate_email": "tanvir.ahmed@example.dev",
            "linkedin_github_url": "https://github.com/tanvir-systems",
            "years_of_experience": 3.5,
            "strongest_project": "Built RAG customer support router with LangChain and PostgreSQL pgvector.",
            "education": "B.Sc. in CSE, North South University",
            "extracted_skills": ["Python", "PostgreSQL", "pgvector", "Docker", "REST APIs"],
            "semantic_similarity": 78.5,
            "rubric_score": 80.0,
            "match_score": 79.6,
            "technical_score": 74.0,
            "final_score": 76.2,
            "matched_strengths": ["Direct pgvector retrieval experience in production"],
            "missing_gaps": ["Limited async concurrency debugging depth"],
            "ai_reasoning_summary": "Passed CV gate cleanly; live technical responses showed solid fundamentals with moderate depth.",
            "ai_latency_ms": 2050,
            "stage": "Completed",
            "has_resume_pdf": False,
            "assessment_status": "graded",
            "tab_switches": 1,
            "paste_burst_count": 0,
            "overtime_flagged": False,
            "time_taken_seconds": 698,
            "grading_feedback": "Good conceptual grasp; minor gaps around database locking edge cases.",
            "question_evaluations": [],
            "created_at": _ts(19),
        },
        {
            "id": "22222222-2222-4222-8222-222222222204",
            "candidate_name": "Sadia Islam",
            "candidate_email": "sadia.islam@example.dev",
            "linkedin_github_url": None,
            "years_of_experience": 2.0,
            "strongest_project": "Developed Django e-commerce REST backend with Celery workers.",
            "education": "B.Sc. in CSE, BRAC University",
            "extracted_skills": ["Python", "Django", "PostgreSQL", "Celery"],
            "semantic_similarity": 70.1,
            "rubric_score": 74.0,
            "match_score": 73.0,
            "technical_score": 0.0,
            "final_score": 29.2,
            "matched_strengths": ["Strong Python & relational PostgreSQL foundations"],
            "missing_gaps": ["No pgvector or LLM structured-output exposure yet"],
            "ai_reasoning_summary": "Qualified for 12-minute verification test; awaiting candidate completion.",
            "ai_latency_ms": 1840,
            "stage": "Testing",
            "has_resume_pdf": False,
            "assessment_status": "pending",
            "tab_switches": 0,
            "paste_burst_count": 0,
            "overtime_flagged": False,
            "time_taken_seconds": None,
            "grading_feedback": None,
            "question_evaluations": [],
            "created_at": _ts(11),
        },
        {
            "id": "22222222-2222-4222-8222-222222222205",
            "candidate_name": "Rashedul Karim",
            "candidate_email": "rashed.karim@example.dev",
            "linkedin_github_url": None,
            "years_of_experience": 1.0,
            "strongest_project": "Created PHP/MySQL inventory CRUD portal for local retail.",
            "education": "B.Sc. in IT, East West University",
            "extracted_skills": ["PHP", "MySQL", "HTML", "CSS", "JavaScript"],
            "semantic_similarity": 41.2,
            "rubric_score": 38.0,
            "match_score": 38.8,
            "technical_score": 0.0,
            "final_score": 15.5,
            "matched_strengths": ["Basic relational SQL schema familiarity"],
            "missing_gaps": ["Missing Python, FastAPI, pgvector, and distributed AI experience"],
            "ai_reasoning_summary": "Did not meet the 70-point CV gate for Senior Backend & AI role.",
            "ai_latency_ms": 1710,
            "stage": "Rejected",
            "has_resume_pdf": False,
            "assessment_status": None,
            "tab_switches": 0,
            "paste_burst_count": 0,
            "overtime_flagged": False,
            "time_taken_seconds": None,
            "grading_feedback": None,
            "question_evaluations": [],
            "created_at": _ts(8),
        },
    ]

    fullstack_candidates: list[dict[str, Any]] = [
        {
            "id": "22222222-2222-4222-8222-222222222206",
            "candidate_name": "Farhan Chowdhury",
            "candidate_email": "farhan.c@example.dev",
            "linkedin_github_url": "https://github.com/farhan-nextjs",
            "years_of_experience": 4.5,
            "strongest_project": "Led Next.js App Router + Supabase multi-tenant analytics dashboard for 40k MAU.",
            "education": "B.Sc. in CSE, IUT",
            "extracted_skills": ["TypeScript", "Next.js", "React", "Tailwind CSS", "Supabase", "PostgreSQL"],
            "semantic_similarity": 90.2,
            "rubric_score": 91.5,
            "match_score": 91.2,
            "technical_score": 90.0,
            "final_score": 90.5,
            "matched_strengths": [
                "Production Next.js App Router SSR & TypeScript strict typing",
                "Supabase SSR cookie session synchronization & RLS integration",
            ],
            "missing_gaps": ["Limited automated Playwright E2E coverage listed"],
            "ai_reasoning_summary": "High-signal full-stack TypeScript engineer with verified SSR architecture intuition.",
            "ai_latency_ms": 1890,
            "stage": "Shortlisted",
            "has_resume_pdf": False,
            "assessment_status": "graded",
            "tab_switches": 0,
            "paste_burst_count": 0,
            "overtime_flagged": False,
            "time_taken_seconds": 605,
            "grading_feedback": "Crisp understanding of Server vs Client boundaries, optimistic UI, and auth token forwarding.",
            "question_evaluations": [],
            "created_at": _ts(20),
        },
        {
            "id": "22222222-2222-4222-8222-222222222207",
            "candidate_name": "Maliha Tabassum",
            "candidate_email": "maliha.t@example.dev",
            "linkedin_github_url": "https://github.com/maliha-ui",
            "years_of_experience": 3.0,
            "strongest_project": "Built accessible B2B SaaS component library and Kanban workflow board in React + TypeScript.",
            "education": "B.Sc. in CSE, SUST",
            "extracted_skills": ["TypeScript", "React", "Next.js", "Tailwind CSS", "REST APIs"],
            "semantic_similarity": 83.0,
            "rubric_score": 84.0,
            "match_score": 83.8,
            "technical_score": 82.0,
            "final_score": 82.7,
            "matched_strengths": ["Strong React/TypeScript UI engineering & component design"],
            "missing_gaps": ["Moderate backend SQL optimization experience"],
            "ai_reasoning_summary": "Strong frontend-leaning full-stack engineer; live test verified solid state management.",
            "ai_latency_ms": 1780,
            "stage": "Completed",
            "has_resume_pdf": False,
            "assessment_status": "graded",
            "tab_switches": 0,
            "paste_burst_count": 0,
            "overtime_flagged": False,
            "time_taken_seconds": 660,
            "grading_feedback": "Clear reasoning on optimistic UI rollbacks and accessible keyboard drawers.",
            "question_evaluations": [],
            "created_at": _ts(16),
        },
        {
            "id": "22222222-2222-4222-8222-222222222208",
            "candidate_name": "Zayed Hossain",
            "candidate_email": "zayed.h@example.dev",
            "linkedin_github_url": None,
            "years_of_experience": 2.5,
            "strongest_project": "Built Node.js + React real-time chat app with WebSockets.",
            "education": "B.Sc. in CSE, AIUB",
            "extracted_skills": ["JavaScript", "TypeScript", "React", "Node.js", "MongoDB"],
            "semantic_similarity": 72.4,
            "rubric_score": 73.0,
            "match_score": 72.9,
            "technical_score": 56.0,
            "final_score": 62.8,
            "matched_strengths": ["Real-time React & Node.js full-stack delivery"],
            "missing_gaps": ["Multiple tab switches and paste burst triggered during timed check"],
            "ai_reasoning_summary": "Passed CV gate; technical answers flagged with integrity alerts.",
            "ai_latency_ms": 1910,
            "stage": "Completed",
            "has_resume_pdf": False,
            "assessment_status": "graded",
            "tab_switches": 4,
            "paste_burst_count": 2,
            "overtime_flagged": False,
            "time_taken_seconds": 715,
            "grading_feedback": "High-level answers lacked concrete Next.js hydration and RLS specifics; integrity flags present.",
            "question_evaluations": [],
            "created_at": _ts(14),
        },
        {
            "id": "22222222-2222-4222-8222-222222222209",
            "candidate_name": "Nusrat Jahan",
            "candidate_email": "nusrat.j@example.dev",
            "linkedin_github_url": None,
            "years_of_experience": 1.5,
            "strongest_project": "University WordPress & WooCommerce agency templates.",
            "education": "B.Sc. in Software Engineering, DIU",
            "extracted_skills": ["WordPress", "JavaScript", "CSS", "HTML"],
            "semantic_similarity": 38.0,
            "rubric_score": 35.0,
            "match_score": 35.8,
            "technical_score": 0.0,
            "final_score": 14.3,
            "matched_strengths": ["HTML/CSS layout experience"],
            "missing_gaps": ["Missing Next.js, TypeScript, and PostgreSQL experience"],
            "ai_reasoning_summary": "Below 70-point screening gate for Full-Stack Next.js role.",
            "ai_latency_ms": 1650,
            "stage": "Applied",
            "has_resume_pdf": False,
            "assessment_status": None,
            "tab_switches": 0,
            "paste_burst_count": 0,
            "overtime_flagged": False,
            "time_taken_seconds": None,
            "grading_feedback": None,
            "question_evaluations": [],
            "created_at": _ts(6),
        },
        {
            "id": "22222222-2222-4222-8222-222222222210",
            "candidate_name": "Imran Mahmud",
            "candidate_email": "imran.m@example.dev",
            "linkedin_github_url": "https://github.com/imran-ts",
            "years_of_experience": 3.5,
            "strongest_project": "Built multi-tenant SaaS invoicing platform with Next.js + PostgreSQL.",
            "education": "B.Sc. in CSE, KUET",
            "extracted_skills": ["TypeScript", "Next.js", "PostgreSQL", "Tailwind CSS", "Docker"],
            "semantic_similarity": 81.5,
            "rubric_score": 82.0,
            "match_score": 81.9,
            "technical_score": 0.0,
            "final_score": 32.8,
            "matched_strengths": ["Multi-tenant PostgreSQL & TypeScript SaaS engineering"],
            "missing_gaps": ["Pending 12-minute verification completion"],
            "ai_reasoning_summary": "High CV alignment; assessment link dispatched and pending start.",
            "ai_latency_ms": 1820,
            "stage": "Testing",
            "has_resume_pdf": False,
            "assessment_status": "pending",
            "tab_switches": 0,
            "paste_burst_count": 0,
            "overtime_flagged": False,
            "time_taken_seconds": None,
            "grading_feedback": None,
            "question_evaluations": [],
            "created_at": _ts(3),
        },
    ]

    jobs = [
        {
            "id": DEMO_JOB_BACKEND_ID,
            "employer_id": DEMO_EMPLOYER_ID,
            "company_name": DEMO_COMPANY_NAME,
            "title": "Senior Backend & AI Engineer",
            "department": "Core Platform",
            "experience_level": "Senior (4+ years)",
            "location": "Remote (Dhaka / Global Overlap)",
            "salary_range": "$75k - $110k / yr",
            "employment_type": "Full-time",
            "calendly_url": "https://calendly.com/acme-cloud/backend-final",
            "description": (
                "Lead Acme Cloud Systems' autonomous AI ingestion, pgvector semantic search, and multi-tenant FastAPI services. "
                "You will design idempotent distributed pipelines, PostgreSQL RLS isolation, and low-latency Gemini workflows."
            ),
            "required_skills": ["Python", "FastAPI", "PostgreSQL", "pgvector", "Redis", "Docker"],
            "is_active": True,
            "applicant_count": len(backend_candidates),
            "qualified_count": sum(1 for c in backend_candidates if c["match_score"] >= 70.0),
            "created_at": _ts(72),
        },
        {
            "id": DEMO_JOB_FULLSTACK_ID,
            "employer_id": DEMO_EMPLOYER_ID,
            "company_name": DEMO_COMPANY_NAME,
            "title": "Full-Stack TypeScript Engineer (Next.js)",
            "department": "Product Engineering",
            "experience_level": "Mid-Senior (3+ years)",
            "location": "Hybrid — Dhaka / Remote",
            "salary_range": "$55k - $85k / yr",
            "employment_type": "Full-time",
            "calendly_url": "https://calendly.com/acme-cloud/fullstack-final",
            "description": (
                "Own Acme Cloud Systems' high-trust SaaS workspace in Next.js App Router, TypeScript, Tailwind CSS, and Supabase SSR. "
                "Deliver sub-second candidate dashboards, proctored assessment rooms, and clean REST integrations."
            ),
            "required_skills": ["TypeScript", "Next.js", "React", "Tailwind CSS", "Supabase", "PostgreSQL"],
            "is_active": True,
            "applicant_count": len(fullstack_candidates),
            "qualified_count": sum(1 for c in fullstack_candidates if c["match_score"] >= 70.0),
            "created_at": _ts(60),
        },
    ]

    leaderboards = {
        DEMO_JOB_BACKEND_ID: {
            "job_id": DEMO_JOB_BACKEND_ID,
            "job_title": "Senior Backend & AI Engineer",
            "company_name": DEMO_COMPANY_NAME,
            "summary": _make_summary(backend_candidates),
            "candidates": sorted(backend_candidates, key=lambda c: c["final_score"], reverse=True),
        },
        DEMO_JOB_FULLSTACK_ID: {
            "job_id": DEMO_JOB_FULLSTACK_ID,
            "job_title": "Full-Stack TypeScript Engineer (Next.js)",
            "company_name": DEMO_COMPANY_NAME,
            "summary": _make_summary(fullstack_candidates),
            "candidates": sorted(fullstack_candidates, key=lambda c: c["final_score"], reverse=True),
        },
    }

    return {
        "company_name": DEMO_COMPANY_NAME,
        "plan_tier": "pro_monthly",
        "read_only": True,
        "jobs": jobs,
        "leaderboards": leaderboards,
    }


@dataclass
class MemoryStore:
    employers: dict[str, dict[str, Any]] = field(default_factory=dict)
    jobs: dict[str, dict[str, Any]] = field(default_factory=dict)
    applications: dict[str, dict[str, Any]] = field(default_factory=dict)
    assessments: dict[str, dict[str, Any]] = field(default_factory=dict)
    notes: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    traces: list[dict[str, Any]] = field(default_factory=list)
    team_members: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    billing_requests: list[dict[str, Any]] = field(default_factory=list)


_MEMORY_STORE: MemoryStore | None = None


def get_memory_store() -> MemoryStore:
    global _MEMORY_STORE
    if _MEMORY_STORE is not None:
        return _MEMORY_STORE

    store = MemoryStore()
    demo = build_demo_workspace()
    for job in demo["jobs"]:
        store.employers[job["employer_id"]] = {
            "id": job["employer_id"],
            "company_name": job["company_name"],
            "email": "talent@acmecloud.dev",
            "plan_tier": "pro_monthly",
            "max_screenings": 9999,
            "screenings_used": 10,
            "calendly_url": "https://calendly.com/acme-cloud/engineering-final",
        }
        embed_input = f"{job['title']} ({job['experience_level']})\nSkills: {', '.join(job['required_skills'])}\n{job['description']}"
        store.jobs[job["id"]] = {
            **job,
            "job_embedding": deterministic_embedding(embed_input),
        }
        board = demo["leaderboards"][job["id"]]
        for c in board["candidates"]:
            summary_txt = f"{c['candidate_name']} {' '.join(c['extracted_skills'])} {c.get('strongest_project') or ''} {c.get('education') or ''}"
            store.applications[c["id"]] = {
                **c,
                "job_id": job["id"],
                "resume_storage_path": None,
                "resume_text": summary_txt,
                "resume_embedding": deterministic_embedding(summary_txt),
            }
            if c.get("assessment_status"):
                q_evals = c.get("question_evaluations") or []
                store.assessments[c["id"]] = {
                    "application_id": c["id"],
                    "questions": [
                        {
                            "id": q["question_id"],
                            "question": q["question"],
                            "expected_concepts": ["architecture", "tradeoffs"],
                        }
                        for q in q_evals
                    ],
                    "answers": [
                        {"question_id": q["question_id"], "answer": q["answer"]}
                        for q in q_evals
                    ],
                    "question_evaluations": [
                        {
                            "question_id": q["question_id"],
                            "score": q["score"],
                            "critique": q["critique"],
                        }
                        for q in q_evals
                    ],
                    "sandbox_language": "python",
                    "sandbox_code": None,
                    "sandbox_output": None,
                    "assessment_started_at": c["created_at"],
                    "submitted_at": c["created_at"],
                    "time_limit_seconds": 720,
                    "time_taken_seconds": c.get("time_taken_seconds"),
                    "tab_switches": c.get("tab_switches", 0),
                    "paste_burst_count": c.get("paste_burst_count", 0),
                    "overtime_flagged": c.get("overtime_flagged", False),
                    "technical_score": c.get("technical_score", 0.0),
                    "grading_feedback": c.get("grading_feedback"),
                    "status": c["assessment_status"],
                }

    _MEMORY_STORE = store
    return _MEMORY_STORE
