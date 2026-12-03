"""Seeds Acme Cloud Systems demo jobs, candidates, and graded assessments into Supabase."""
from __future__ import annotations

import uuid

from app.core.security import get_supabase_admin
from app.services.demo_store import build_demo_workspace
from app.services.vector_service import generate_embedding


def seed_demo_data() -> None:
    supabase = get_supabase_admin()
    if supabase is None:
        print("Supabase is not configured. Demo workspace runs via in-memory mode.")
        return

    workspace = build_demo_workspace()
    for job in workspace["jobs"]:
        embed_input = f"{job['title']} ({job['experience_level']})\nSkills: {', '.join(job['required_skills'])}\n{job['description']}"
        vec, _ = generate_embedding(embed_input, "RETRIEVAL_DOCUMENT")
        supabase.table("jobs").upsert(
            {
                "id": job["id"],
                "employer_id": job["employer_id"],
                "company_name": job["company_name"],
                "title": job["title"],
                "department": job["department"],
                "experience_level": job["experience_level"],
                "location": job["location"],
                "salary_range": job["salary_range"],
                "employment_type": job["employment_type"],
                "calendly_url": job["calendly_url"],
                "description": job["description"],
                "required_skills": job["required_skills"],
                "job_embedding": vec,
                "is_active": job["is_active"],
            }
        ).execute()

        board = workspace["leaderboards"][job["id"]]
        for c in board["candidates"]:
            summary = f"{c['candidate_name']} {' '.join(c['extracted_skills'])} {c.get('strongest_project') or ''}"
            c_vec, _ = generate_embedding(summary, "RETRIEVAL_DOCUMENT")
            supabase.table("applications").upsert(
                {
                    "id": c["id"],
                    "job_id": job["id"],
                    "candidate_name": c["candidate_name"],
                    "candidate_email": c["candidate_email"],
                    "linkedin_github_url": c["linkedin_github_url"],
                    "resume_text": summary,
                    "years_of_experience": c["years_of_experience"],
                    "strongest_project": c["strongest_project"],
                    "education": c["education"],
                    "extracted_skills": c["extracted_skills"],
                    "resume_embedding": c_vec,
                    "semantic_similarity": c["semantic_similarity"],
                    "rubric_score": c["rubric_score"],
                    "match_score": c["match_score"],
                    "technical_score": c["technical_score"],
                    "final_score": c["final_score"],
                    "matched_strengths": c["matched_strengths"],
                    "missing_gaps": c["missing_gaps"],
                    "ai_reasoning_summary": c["ai_reasoning_summary"],
                    "ai_latency_ms": c["ai_latency_ms"],
                    "stage": c["stage"],
                }
            ).execute()

            if c.get("assessment_status"):
                q_evals = c.get("question_evaluations") or []
                supabase.table("assessments").upsert(
                    {
                        "id": str(uuid.uuid5(uuid.NAMESPACE_DNS, c["id"])),
                        "application_id": c["id"],
                        "questions": [
                            {"id": q["question_id"], "question": q["question"]} for q in q_evals
                        ],
                        "answers": [
                            {"question_id": q["question_id"], "answer": q["answer"]} for q in q_evals
                        ],
                        "question_evaluations": [
                            {
                                "question_id": q["question_id"],
                                "score": q["score"],
                                "critique": q["critique"],
                            }
                            for q in q_evals
                        ],
                        "tab_switches": c["tab_switches"],
                        "paste_burst_count": c["paste_burst_count"],
                        "overtime_flagged": c["overtime_flagged"],
                        "time_taken_seconds": c["time_taken_seconds"],
                        "technical_score": c["technical_score"],
                        "grading_feedback": c["grading_feedback"],
                        "status": c["assessment_status"],
                    }
                ).execute()

    print(f"Seeded {len(workspace['jobs'])} demo jobs into Supabase.")


if __name__ == "__main__":
    seed_demo_data()
