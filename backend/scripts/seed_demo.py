"""Seed the read-only Acme Cloud Systems demo workspace into Supabase."""

import sys

from app.core.clients import build_supabase_admin_client
from app.core.config import get_settings
from app.services.demo_data import (
    DEMO_COMPANY_NAME,
    DEMO_EMPLOYER_ID,
    build_demo_workspace,
)


def seed_demo() -> None:
    settings = get_settings()
    if not settings.supabase_configured:
        print(
            "ERROR: Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env first.",
            file=sys.stderr,
        )
        raise SystemExit(1)

    supabase = build_supabase_admin_client(settings)
    workspace = build_demo_workspace()
    demo_email = "demo@acmecloud.veltrixhire.local"

    try:
        supabase.auth.admin.create_user(
            {
                "id": DEMO_EMPLOYER_ID,
                "email": demo_email,
                "password": "DemoUser!Veltrix2026",
                "email_confirm": True,
                "user_metadata": {"company_name": DEMO_COMPANY_NAME},
            }
        )
    except Exception:
        # User already exists
        pass

    supabase.table("employers").upsert(
        {
            "id": DEMO_EMPLOYER_ID,
            "company_name": DEMO_COMPANY_NAME,
            "email": demo_email,
            "plan_tier": "pro_monthly",
            "max_screenings": 9999,
            "screenings_used": 10,
        }
    ).execute()

    for job in workspace.jobs:
        supabase.table("jobs").upsert(
            {
                "id": job.id,
                "employer_id": DEMO_EMPLOYER_ID,
                "company_name": job.company_name,
                "title": job.title,
                "department": job.department,
                "experience_level": job.experience_level,
                "location": job.location,
                "salary_range": job.salary_range,
                "employment_type": job.employment_type,
                "description": job.description,
                "required_skills": job.required_skills,
                "is_active": job.is_active,
            }
        ).execute()

        board = workspace.leaderboards[job.id]
        for candidate in board.candidates:
            supabase.table("applications").upsert(
                {
                    "id": candidate.id,
                    "job_id": job.id,
                    "candidate_name": candidate.candidate_name,
                    "candidate_email": candidate.candidate_email,
                    "linkedin_github_url": candidate.linkedin_github_url,
                    "resume_text": f"Demo resume text for {candidate.candidate_name}. {candidate.strongest_project or ''}",
                    "years_of_experience": candidate.years_of_experience,
                    "strongest_project": candidate.strongest_project,
                    "education": candidate.education,
                    "extracted_skills": candidate.extracted_skills,
                    "semantic_similarity": candidate.semantic_similarity,
                    "rubric_score": candidate.rubric_score,
                    "match_score": candidate.match_score,
                    "matched_strengths": candidate.matched_strengths,
                    "missing_gaps": candidate.missing_gaps,
                    "ai_reasoning_summary": candidate.ai_reasoning_summary,
                    "ai_latency_ms": candidate.ai_latency_ms,
                    "technical_score": candidate.technical_score,
                    "final_score": candidate.final_score,
                    "stage": candidate.stage,
                }
            ).execute()

            if candidate.assessment_status:
                supabase.table("assessments").upsert(
                    {
                        "application_id": candidate.id,
                        "questions": [
                            {
                                "id": q.question_id,
                                "question": q.question,
                                "expected_concepts": ["architecture", "tradeoffs"],
                            }
                            for q in candidate.question_evaluations
                        ],
                        "answers": [
                            {"question_id": q.question_id, "answer": q.answer}
                            for q in candidate.question_evaluations
                        ],
                        "question_evaluations": [
                            {
                                "question_id": q.question_id,
                                "score": q.score,
                                "critique": q.critique,
                            }
                            for q in candidate.question_evaluations
                        ],
                        "time_taken_seconds": candidate.time_taken_seconds,
                        "tab_switches": candidate.tab_switches,
                        "paste_burst_count": candidate.paste_burst_count,
                        "overtime_flagged": candidate.overtime_flagged,
                        "technical_score": candidate.technical_score,
                        "grading_feedback": candidate.grading_feedback,
                        "status": candidate.assessment_status,
                    },
                    on_conflict="application_id",
                ).execute()

    print(f"Seeded {DEMO_COMPANY_NAME} demo workspace (2 jobs, 10 candidates) successfully.")


if __name__ == "__main__":
    seed_demo()
