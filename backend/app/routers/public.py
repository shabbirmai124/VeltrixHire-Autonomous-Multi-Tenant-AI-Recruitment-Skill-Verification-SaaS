from __future__ import annotations

import uuid
from functools import lru_cache
from fastapi import APIRouter, File, Form, Request, UploadFile
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.rate_limit import check_sliding_window_rate_limit, extract_client_ip
from app.core.security import ApiHttpError, sanitize_external_url
from app.services.ai_engine import (
    evaluate_resume,
    generate_assessment_questions,
    generate_embedding,
)
from app.services.auth_dep import (
    PASS_GATE_THRESHOLD,
    to_leaderboard_candidate,
    utc_now_iso,
)
from app.services.demo_data import DEMO_PENDING_ASSESSMENT_ID, build_demo_seed_payload
from app.services.email import send_assessment_invite_email
from app.services.pdf_parser import ResumeValidationError, extract_resume_document
from app.services.store import get_memory_store, record_memory_trace
from app.services.vector import compute_hybrid_match_score, cosine_similarity

router = APIRouter(prefix="/api/v1", tags=["public"])


def _clamp_threshold(val: int | float | None) -> int:
    if val is None:
        return int(PASS_GATE_THRESHOLD)
    return max(50, min(90, round(float(val))))


def _clamp_minutes(val: int | float | None) -> int:
    if val is None:
        return 12
    return max(5, min(30, round(float(val))))


@router.get("/health")
async def v1_health() -> dict[str, object]:
    settings = get_settings()
    return {
        "status": "ok",
        "app_name": settings.app_name,
        "version": settings.app_version,
        "runtime": "python-fastapi",
        "integrations": {
            "supabase_configured": settings.supabase_configured,
            "gemini_configured": settings.gemini_configured,
        },
    }


@router.get("/demo/workspace")
async def get_demo_workspace() -> dict[str, object]:
    return _public_demo_snapshot()


@lru_cache(maxsize=1)
def _public_demo_snapshot() -> dict[str, object]:
    # Build once from synthetic fixtures. Never read mutable applicant data or
    # private reviewer notes, even when a sample job has received applications.
    seed = build_demo_seed_payload()
    demo_jobs = seed["jobs"]
    demo_jobs.sort(key=lambda j: j["created_at"], reverse=True)

    jobs_out: list[dict[str, object]] = []
    leaderboards: dict[str, dict[str, object]] = {}

    for job in demo_jobs:
        apps = [a for a in seed["applications"].values() if a["job_id"] == job["id"]]
        apps.sort(key=lambda a: a["final_score"], reverse=True)
        cands = [
            to_leaderboard_candidate(a, seed["assessments"].get(a["id"])) for a in apps
        ]
        gate = float(job.get("pass_threshold", PASS_GATE_THRESHOLD))
        passed_gate = sum(1 for c in cands if c["match_score"] >= gate)
        completed_ver = sum(1 for c in cands if c["assessment_status"] == "graded")
        shortlisted = sum(1 for c in cands if c["stage"] == "Shortlisted")
        avg_final = round(
            sum(c["final_score"] for c in cands) / len(cands), 1
        ) if cands else 0.0

        jobs_out.append(
            {
                **{k: v for k, v in job.items() if k != "job_embedding"},
                "applicant_count": len(cands),
                "qualified_count": passed_gate,
            }
        )
        leaderboards[job["id"]] = {
            "job_id": job["id"],
            "job_title": job["title"],
            "company_name": job["company_name"],
            "summary": {
                "total_applied": len(cands),
                "passed_cv_gate": passed_gate,
                "completed_verification": completed_ver,
                "shortlisted_count": shortlisted,
                "avg_final_score": avg_final,
            },
            "candidates": cands,
        }

    return {
        "read_only": True,
        "plan_tier": seed["employer"]["plan_tier"],
        "company_name": "Acme Cloud Systems",
        "demo_pending_assessment_id": DEMO_PENDING_ASSESSMENT_ID,
        "jobs": jobs_out,
        "leaderboards": leaderboards,
        "notes": {},
    }


@router.get("/demo/jobs/{job_id}")
async def get_demo_job(job_id: str) -> dict[str, object]:
    workspace = await get_demo_workspace()
    leaderboards = workspace["leaderboards"]
    assert isinstance(leaderboards, dict)
    if job_id not in leaderboards:
        raise ApiHttpError(404, "Demo job not found.")
    return leaderboards[job_id]


@router.get("/public/jobs")
async def list_public_jobs(
    q: str | None = None, location: str | None = None
) -> list[dict[str, object]]:
    store = get_memory_store()
    q_lower = (q or "").strip().lower()
    loc_lower = (location or "").strip().lower()
    rows = [
        {
            "id": j["id"],
            "company_name": j["company_name"],
            "title": j["title"],
            "department": j["department"],
            "experience_level": j["experience_level"],
            "location": j["location"],
            "salary_range": j.get("salary_range"),
            "employment_type": j["employment_type"],
            "description": j["description"],
            "required_skills": j["required_skills"],
            "pass_threshold": _clamp_threshold(j.get("pass_threshold")),
            "assessment_minutes": _clamp_minutes(j.get("assessment_minutes")),
            "is_active": bool(j["is_active"]),
            "created_at": j["created_at"],
        }
        for j in store.jobs.values()
        if j["is_active"]
    ]
    rows.sort(key=lambda r: str(r["created_at"]), reverse=True)

    filtered: list[dict[str, object]] = []
    for row in rows:
        if q_lower:
            hay = " ".join(
                [
                    str(row["title"]),
                    str(row["company_name"]),
                    str(row["description"]),
                    " ".join(row["required_skills"]),  # type: ignore[arg-type]
                ]
            ).lower()
            if q_lower not in hay:
                continue
        if loc_lower and loc_lower not in str(row["location"]).lower():
            continue
        filtered.append(row)
    return filtered


@router.get("/public/jobs/{job_id}")
async def get_public_job(job_id: str) -> dict[str, object]:
    store = get_memory_store()
    job = store.jobs.get(job_id)
    if not job or not job["is_active"]:
        raise ApiHttpError(
            404,
            "This job posting was not found or is no longer accepting applications.",
        )
    return {
        "id": job["id"],
        "company_name": job["company_name"],
        "title": job["title"],
        "department": job["department"],
        "experience_level": job["experience_level"],
        "location": job["location"],
        "salary_range": job.get("salary_range"),
        "employment_type": job["employment_type"],
        "description": job["description"],
        "required_skills": job["required_skills"],
        "pass_threshold": _clamp_threshold(job.get("pass_threshold")),
        "assessment_minutes": _clamp_minutes(job.get("assessment_minutes")),
        "is_active": bool(job["is_active"]),
        "created_at": job["created_at"],
    }


@router.post("/jobs/{job_id}/apply", status_code=201)
async def apply_to_job(
    request: Request,
    job_id: str,
    file: UploadFile = File(...),
    candidate_name: str = Form(default=""),
    candidate_email: str = Form(default=""),
    linkedin_github_url: str = Form(default=""),
):
    ip = extract_client_ip(dict(request.headers))
    rl = check_sliding_window_rate_limit(f"apply:{ip}", 10, 60.0)
    if not rl.allowed:
        return JSONResponse(
            {"detail": f"Rate limit exceeded. Retry in {rl.retry_after_seconds}s."},
            status_code=429,
            headers={"Retry-After": str(rl.retry_after_seconds)},
        )

    safe_profile_url = (
        sanitize_external_url(linkedin_github_url)
        if linkedin_github_url.strip()
        else None
    )
    if linkedin_github_url.strip() and not safe_profile_url:
        raise ApiHttpError(
            400, "Portfolio or LinkedIn/GitHub URL must start with http:// or https://."
        )

    file_bytes = await file.read()
    try:
        extracted = extract_resume_document(
            file.filename or "", file.content_type, file_bytes
        )
    except ResumeValidationError as exc:
        raise ApiHttpError(exc.status, exc.message) from exc

    store = get_memory_store()
    job = store.jobs.get(job_id)
    if not job or not job["is_active"]:
        raise ApiHttpError(404, "Job not found or currently paused.")

    emp = store.employers.get(job["employer_id"])
    if (
        emp
        and emp["plan_tier"] == "free_pilot"
        and emp["screenings_used"] >= emp["max_screenings"]
    ):
        raise ApiHttpError(
            402,
            "This employer's Free Pilot screening quota (15 candidates) has been reached.",
        )

    norm_email = candidate_email.strip().lower()
    if norm_email:
        for existing_app in store.applications.values():
            if (
                existing_app["job_id"] == job_id
                and existing_app["candidate_email"].lower() == norm_email
            ):
                raise ApiHttpError(
                    409,
                    "An application with this email has already been submitted for this role.",
                )

    eval_data, eval_usage = evaluate_resume(
        extracted.raw_text,
        job["title"],
        job["description"],
        job["required_skills"],
    )
    resolved_email = norm_email or str(eval_data.get("email", "")).strip().lower()
    if not resolved_email or "@" not in resolved_email:
        raise ApiHttpError(400, "Please enter your email address in the application form.")

    if not norm_email:
        for existing_app in store.applications.values():
            if (
                existing_app["job_id"] == job_id
                and existing_app["candidate_email"].lower() == resolved_email
            ):
                raise ApiHttpError(
                    409,
                    "An application with this email has already been submitted for this role.",
                )

    resolved_name = candidate_name.strip() or str(eval_data.get("full_name", "")).strip() or "Candidate"
    resume_vec, embed_usage = generate_embedding(extracted.raw_text, "RETRIEVAL_DOCUMENT")
    cos_sim = cosine_similarity(job["job_embedding"], resume_vec)
    similarity_pct, hybrid_score = compute_hybrid_match_score(
        float(eval_data.get("rubric_score", 0)), cos_sim
    )

    gate_threshold = _clamp_threshold(job.get("pass_threshold"))
    time_limit_seconds = _clamp_minutes(job.get("assessment_minutes")) * 60
    qualified = hybrid_score >= gate_threshold
    stage = "Testing" if qualified else "Applied"
    total_latency = eval_usage.latency_ms + embed_usage.latency_ms

    app_id = str(uuid.uuid4())
    questions: list[dict[str, object]] = []
    if qualified:
        questions, q_usage = generate_assessment_questions(
            job["title"],
            job["required_skills"],
            eval_data.get("strongest_project"),
        )
        total_latency += q_usage.latency_ms
        record_memory_trace(
            store,
            job["employer_id"],
            "question_gen",
            q_usage.model,
            q_usage.prompt_tokens,
            q_usage.completion_tokens,
            q_usage.latency_ms,
        )

    record_memory_trace(
        store,
        job["employer_id"],
        "resume_eval",
        eval_usage.model,
        eval_usage.prompt_tokens,
        eval_usage.completion_tokens,
        eval_usage.latency_ms,
    )
    record_memory_trace(
        store,
        job["employer_id"],
        "resume_embedding",
        embed_usage.model,
        embed_usage.prompt_tokens,
        embed_usage.completion_tokens,
        embed_usage.latency_ms,
    )

    store.applications[app_id] = {
        "id": app_id,
        "job_id": job_id,
        "candidate_name": resolved_name,
        "candidate_email": resolved_email,
        "linkedin_github_url": safe_profile_url,
        "resume_storage_path": None,
        "resume_text": extracted.raw_text,
        "years_of_experience": float(eval_data.get("years_of_experience", 0)),
        "strongest_project": eval_data.get("strongest_project"),
        "education": eval_data.get("education"),
        "extracted_skills": list(eval_data.get("core_skills", [])),
        "resume_embedding": resume_vec,
        "semantic_similarity": similarity_pct,
        "rubric_score": float(eval_data.get("rubric_score", 0)),
        "match_score": hybrid_score,
        "technical_score": 0.0,
        "final_score": round(0.4 * hybrid_score, 1),
        "matched_strengths": list(eval_data.get("matched_strengths", [])),
        "missing_gaps": list(eval_data.get("missing_gaps", [])),
        "ai_reasoning_summary": eval_data.get("reasoning_summary"),
        "ai_latency_ms": total_latency,
        "stage": stage,
        "created_at": utc_now_iso(),
    }

    if emp:
        emp["screenings_used"] = int(emp["screenings_used"]) + 1

    if qualified:
        store.assessments[app_id] = {
            "application_id": app_id,
            "questions": questions,
            "answers": [],
            "question_evaluations": [],
            "sandbox_language": "python",
            "sandbox_code": None,
            "sandbox_output": None,
            "assessment_started_at": None,
            "submitted_at": None,
            "time_limit_seconds": time_limit_seconds,
            "time_taken_seconds": None,
            "tab_switches": 0,
            "paste_burst_count": 0,
            "overtime_flagged": False,
            "technical_score": 0.0,
            "grading_feedback": None,
            "status": "pending",
        }
        send_assessment_invite_email(
            resolved_email,
            resolved_name,
            job["company_name"],
            job["title"],
            hybrid_score,
            f"/assessment/{app_id}",
        )

    return {
        "application_id": app_id,
        "job_id": job_id,
        "candidate_name": resolved_name,
        "stage": stage,
        "match_score": hybrid_score,
        "semantic_similarity": similarity_pct,
        "rubric_score": float(eval_data.get("rubric_score", 0)),
        "matched_strengths": list(eval_data.get("matched_strengths", [])),
        "missing_gaps": list(eval_data.get("missing_gaps", [])),
        "qualified_for_assessment": qualified,
        "assessment_url": f"/assessment/{app_id}" if qualified else None,
        "ai_latency_ms": total_latency,
    }
