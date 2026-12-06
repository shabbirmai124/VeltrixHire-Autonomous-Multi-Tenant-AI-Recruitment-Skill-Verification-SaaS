from __future__ import annotations

import os
import secrets
from typing import Any

from app.core.security import hash_local_password
from app.services.vector import deterministic_embedding

DEMO_EMPLOYER_ID = "00000000-0000-4000-8000-000000000001"
DEMO_ACCOUNT_EMAIL = "talent@acmecloud.dev"
DEMO_ACCOUNT_PASSWORD = (
    os.getenv("DEMO_ACCOUNT_PASSWORD", "").strip() or secrets.token_hex(16)
)

DEMO_JOB_BACKEND_ID = "11111111-1111-4111-8111-111111111111"
DEMO_JOB_FRONTEND_ID = "22222222-2222-4222-8222-222222222222"
DEMO_JOB_ML_ID = "33333333-3333-4333-8333-333333333333"
DEMO_PENDING_ASSESSMENT_ID = "44444444-4444-4444-8444-444444444444"


def build_demo_seed_payload() -> dict[str, Any]:
    salt, pwd_hash = hash_local_password(DEMO_ACCOUNT_PASSWORD)

    jobs: list[dict[str, Any]] = [
        {
            "id": DEMO_JOB_BACKEND_ID,
            "employer_id": DEMO_EMPLOYER_ID,
            "company_name": "Acme Cloud Systems",
            "title": "Senior Backend & Distributed Systems Engineer",
            "department": "Core Platform",
            "experience_level": "Senior",
            "location": "Remote (Global)",
            "salary_range": "$135k - $175k",
            "employment_type": "Full-time",
            "calendly_url": "https://calendly.com/acme-cloud/eng-panel",
            "description": (
                "Architect multi-tenant PostgreSQL + pgvector ingestion pipelines, "
                "idempotent FastAPI services, and low-latency telemetry collectors handling 40k req/sec."
            ),
            "required_skills": ["Python", "FastAPI", "PostgreSQL", "pgvector", "Docker", "Redis"],
            "pass_threshold": 70,
            "assessment_minutes": 12,
            "is_active": True,
            "created_at": "2026-11-15T10:00:00Z",
        },
        {
            "id": DEMO_JOB_FRONTEND_ID,
            "employer_id": DEMO_EMPLOYER_ID,
            "company_name": "Acme Cloud Systems",
            "title": "Staff Full-Stack TypeScript Engineer",
            "department": "Product Infrastructure",
            "experience_level": "Staff / Principal",
            "location": "San Francisco / Remote",
            "salary_range": "$155k - $195k",
            "employment_type": "Full-time",
            "calendly_url": "https://calendly.com/acme-cloud/staff-sync",
            "description": (
                "Own real-time collaborative Next.js App Router surfaces, strict TypeScript design systems, "
                "and edge-cached REST/WebSocket gateways."
            ),
            "required_skills": ["TypeScript", "Next.js", "React", "PostgreSQL", "Tailwind CSS"],
            "pass_threshold": 70,
            "assessment_minutes": 12,
            "is_active": True,
            "created_at": "2026-11-18T11:30:00Z",
        },
        {
            "id": DEMO_JOB_ML_ID,
            "employer_id": DEMO_EMPLOYER_ID,
            "company_name": "Acme Cloud Systems",
            "title": "Applied AI & Retrieval Systems Engineer",
            "department": "Applied AI",
            "experience_level": "Mid-Senior",
            "location": "London / Remote",
            "salary_range": "$125k - $165k",
            "employment_type": "Full-time",
            "calendly_url": "https://calendly.com/acme-cloud/ai-panel",
            "description": (
                "Build evaluation harnesses, structured output guardrails, hybrid BM25+vector retrieval pipelines, "
                "and latency/cost observability for Gemini production workflows."
            ),
            "required_skills": ["Python", "Gemini API", "pgvector", "RAG", "PyTest"],
            "pass_threshold": 70,
            "assessment_minutes": 12,
            "is_active": True,
            "created_at": "2026-11-20T09:15:00Z",
        },
    ]

    for job in jobs:
        embed_text = f"{job['title']} ({job['experience_level']})\nSkills: {', '.join(job['required_skills'])}\n{job['description']}"
        job["job_embedding"] = deterministic_embedding(embed_text)

    specs = [
        # Backend role (6 candidates, includes DEMO_PENDING_ASSESSMENT_ID)
        ("a1010101-1111-4111-8111-000000000001", DEMO_JOB_BACKEND_ID, "Nadia Rahman", "nadia.rahman@devmail.io", 7.0, 92.0, 94.0, "Shortlisted", "graded", 0, 0, False),
        ("a1010101-1111-4111-8111-000000000002", DEMO_JOB_BACKEND_ID, "Marcus Chen", "marcus.chen@devmail.io", 6.0, 88.0, 89.5, "Completed", "graded", 0, 0, False),
        ("a1010101-1111-4111-8111-000000000003", DEMO_JOB_BACKEND_ID, "Elena Petrova", "elena.p@devmail.io", 5.5, 81.0, 77.0, "Completed", "graded", 2, 1, False),
        (DEMO_PENDING_ASSESSMENT_ID, DEMO_JOB_BACKEND_ID, "Tariq Hasan", "tariq.hasan@devmail.io", 5.0, 84.0, 0.0, "Testing", "pending", 0, 0, False),
        ("a1010101-1111-4111-8111-000000000005", DEMO_JOB_BACKEND_ID, "Samir Patel", "samir.patel@devmail.io", 4.0, 74.0, 68.0, "Completed", "graded", 1, 0, True),
        ("a1010101-1111-4111-8111-000000000006", DEMO_JOB_BACKEND_ID, "Jordan Blake", "jordan.b@devmail.io", 2.0, 56.0, 0.0, "Applied", None, 0, 0, False),
        # Frontend role (4 candidates)
        ("b2020202-2222-4222-8222-000000000001", DEMO_JOB_FRONTEND_ID, "Sora Takahashi", "sora.t@devmail.io", 8.0, 91.0, 93.0, "Shortlisted", "graded", 0, 0, False),
        ("b2020202-2222-4222-8222-000000000002", DEMO_JOB_FRONTEND_ID, "Liam O'Connor", "liam.oc@devmail.io", 6.0, 85.0, 82.0, "Completed", "graded", 1, 0, False),
        ("b2020202-2222-4222-8222-000000000003", DEMO_JOB_FRONTEND_ID, "Priya Nair", "priya.nair@devmail.io", 4.5, 76.0, 79.0, "Completed", "graded", 0, 0, False),
        ("b2020202-2222-4222-8222-000000000004", DEMO_JOB_FRONTEND_ID, "Daniel Kim", "daniel.k@devmail.io", 2.5, 59.0, 0.0, "Rejected", None, 0, 0, False),
        # AI role (4 candidates)
        ("c3030303-3333-4333-8333-000000000001", DEMO_JOB_ML_ID, "Dr. Amina Yusuf", "amina.yusuf@devmail.io", 6.5, 93.0, 95.0, "Shortlisted", "graded", 0, 0, False),
        ("c3030303-3333-4333-8333-000000000002", DEMO_JOB_ML_ID, "Henrik Lindqvist", "henrik.l@devmail.io", 5.0, 82.0, 84.0, "Completed", "graded", 0, 1, False),
        ("c3030303-3333-4333-8333-000000000003", DEMO_JOB_ML_ID, "Chloe Moreau", "chloe.m@devmail.io", 4.0, 78.0, 72.0, "Completed", "graded", 2, 0, False),
        ("c3030303-3333-4333-8333-000000000004", DEMO_JOB_ML_ID, "Victor Silva", "victor.s@devmail.io", 1.5, 52.0, 0.0, "Applied", None, 0, 0, False),
    ]

    job_skills = {j["id"]: j["required_skills"] for j in jobs}
    applications: dict[str, dict[str, Any]] = {}
    assessments: dict[str, dict[str, Any]] = {}

    for app_id, job_id, name, email, yoe, match_score, tech_score, stage, assess_status, tabs, pastes, overtime in specs:
        skills = job_skills[job_id]
        final_score = round(0.4 * match_score + (0.6 * tech_score if tech_score > 0 else 0.0), 1)
        emb = deterministic_embedding(f"{name} {' '.join(skills)} {yoe} years production systems")
        applications[app_id] = {
            "id": app_id,
            "job_id": job_id,
            "candidate_name": name,
            "candidate_email": email,
            "linkedin_github_url": f"https://github.com/{name.lower().replace(' ', '').replace('.', '')}",
            "resume_storage_path": None,
            "resume_text": f"{name} - {yoe} years engineering experience across {', '.join(skills)}.",
            "years_of_experience": yoe,
            "strongest_project": f"Architected fault-tolerant {skills[0]} + {skills[1]} platform reducing p99 latency by 48%.",
            "education": "B.Sc. Computer Science",
            "extracted_skills": skills,
            "resume_embedding": emb,
            "semantic_similarity": round(match_score - 3.0, 1),
            "rubric_score": match_score,
            "match_score": match_score,
            "technical_score": tech_score,
            "final_score": final_score,
            "matched_strengths": [
                f"Production delivery with {skills[0]} & {skills[1]}",
                "Clear system latency & durability instincts",
                "Quantified reliability ownership",
            ],
            "missing_gaps": [
                "Deep multi-region failover drill validation",
                "Verify live SQL query plan tuning under load",
            ],
            "ai_reasoning_summary": f"Strong alignment across {', '.join(skills[:3])} with {yoe} years of hands-on production ownership.",
            "ai_latency_ms": 420,
            "stage": stage,
            "created_at": "2026-11-22T14:20:00Z",
        }

        if assess_status is not None:
            questions = [
                {
                    "id": 1,
                    "question": f"How do you guarantee strict idempotency & zero duplicate billing in {skills[0]} under retry storms?",
                    "expected_concepts": ["idempotency", "transaction", "unique", "retry"],
                },
                {
                    "id": 2,
                    "question": f"Diagnose a p99 spike above 2.1s on {skills[1]} + database pooling during peak load.",
                    "expected_concepts": ["pool", "index", "timeout", "backpressure"],
                },
                {
                    "id": 3,
                    "question": "Outline your multi-tenant isolation & audit boundary design for enterprise SaaS.",
                    "expected_concepts": ["rls", "tenant", "audit", "csrf"],
                },
            ]
            assessments[app_id] = {
                "application_id": app_id,
                "questions": questions,
                "answers": [] if assess_status == "pending" else [
                    {"question_id": q["id"], "answer": f"Applied {skills[0]} idempotency keys, bounded pools, and RLS tenant isolation."}
                    for q in questions
                ],
                "question_evaluations": [] if assess_status == "pending" else [
                    {
                        "question_id": q["id"],
                        "question": q["question"],
                        "answer": f"Applied {skills[0]} idempotency keys, bounded pools, and RLS tenant isolation.",
                        "score": tech_score,
                        "critique": "Demonstrated clear systems reasoning and explicit trade-off analysis.",
                    }
                    for q in questions
                ],
                "sandbox_language": "python",
                "sandbox_code": "def idempotency_key(request_id: str) -> str:\n    return f'tx:{request_id}'\nprint(idempotency_key('ord_991'))",
                "sandbox_output": "tx:ord_991" if assess_status == "graded" else None,
                "assessment_started_at": None,
                "submitted_at": "2026-11-23T09:10:00Z" if assess_status == "graded" else None,
                "time_limit_seconds": 720,
                "time_taken_seconds": 590 if assess_status == "graded" else None,
                "tab_switches": tabs,
                "paste_burst_count": pastes,
                "overtime_flagged": overtime,
                "technical_score": tech_score,
                "grading_feedback": (
                    f"Strong architectural execution across {skills[0]} concurrency and isolation."
                    if assess_status == "graded"
                    else None
                ),
                "status": assess_status,
            }

    return {
        "employer": {
            "id": DEMO_EMPLOYER_ID,
            "company_name": "Acme Cloud Systems",
            "email": DEMO_ACCOUNT_EMAIL,
            "plan_tier": "pro_monthly",
            "max_screenings": 9999,
            "screenings_used": 14,
            "calendly_url": "https://calendly.com/acme-cloud/eng-panel",
        },
        "account": {
            "email": DEMO_ACCOUNT_EMAIL,
            "employer_id": DEMO_EMPLOYER_ID,
            "company_name": "Acme Cloud Systems",
            "password_salt": salt,
            "password_hash": pwd_hash,
            "created_at": "2026-11-01T08:00:00Z",
        },
        "jobs": jobs,
        "applications": applications,
        "assessments": assessments,
    }
