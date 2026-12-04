from __future__ import annotations

import uuid
from fastapi import APIRouter, Depends, Response

from app.core.security import (
    ApiHttpError,
    AuthenticatedEmployer,
    escape_csv_cell,
    require_role,
    sanitize_external_url,
)
from app.models.schemas import (
    JobCreateRequest,
    JobPolishRequest,
    JobUpdateRequest,
    SemanticSearchRequest,
)
from app.services.ai_engine import generate_embedding, polish_job_description
from app.services.auth_dep import (
    PASS_GATE_THRESHOLD,
    get_current_employer,
    require_csrf_safe_mutation,
    to_leaderboard_candidate,
    utc_now_iso,
)
from app.services.store import (
    get_memory_store,
    record_audit_event,
    record_memory_trace,
)
from app.services.vector import cosine_similarity

router = APIRouter(prefix="/api/v1/jobs", tags=["jobs"])


def _normalize_skills(skills: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for raw in skills:
        s = raw.strip()
        if s and s.lower() not in seen:
            seen.add(s.lower())
            out.append(s)
    return out


def _require_job_owner(job_id: str, employer_id: str) -> dict:
    store = get_memory_store()
    job = store.jobs.get(job_id)
    if not job:
        raise ApiHttpError(404, "Job not found.")
    if job["employer_id"] != employer_id:
        raise ApiHttpError(403, "You do not have permission to access this job.")
    return job


def _validate_optional_url(raw: str | None, label: str) -> str | None:
    if not raw or not raw.strip():
        return None
    safe = sanitize_external_url(raw)
    if not safe:
        raise ApiHttpError(400, f"{label} must start with http:// or https://.")
    return safe


def _serialize_employer_job(job: dict) -> dict:
    store = get_memory_store()
    apps = [a for a in store.applications.values() if a["job_id"] == job["id"]]
    gate = float(job.get("pass_threshold", PASS_GATE_THRESHOLD))
    return {
        "id": job["id"],
        "employer_id": job["employer_id"],
        "company_name": job["company_name"],
        "title": job["title"],
        "department": job["department"],
        "experience_level": job["experience_level"],
        "location": job["location"],
        "salary_range": job.get("salary_range"),
        "employment_type": job["employment_type"],
        "calendly_url": job.get("calendly_url"),
        "description": job["description"],
        "required_skills": job["required_skills"],
        "pass_threshold": int(job.get("pass_threshold", 70)),
        "assessment_minutes": int(job.get("assessment_minutes", 12)),
        "is_active": bool(job["is_active"]),
        "applicant_count": len(apps),
        "qualified_count": sum(1 for a in apps if a["match_score"] >= gate),
        "created_at": job["created_at"],
    }


@router.get("")
async def list_employer_jobs(
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    store = get_memory_store()
    jobs = [j for j in store.jobs.values() if j["employer_id"] == employer.id]
    jobs.sort(key=lambda j: j["created_at"], reverse=True)
    return [_serialize_employer_job(j) for j in jobs]


@router.post("/polish")
async def polish_job(
    body: JobPolishRequest,
    employer: AuthenticatedEmployer = Depends(require_csrf_safe_mutation),
):
    require_role(employer, "owner", "recruiter")
    data, usage = polish_job_description(
        body.title.strip(),
        body.rough_bullets.strip(),
        body.experience_level,
        _normalize_skills(body.required_skills),
    )
    record_memory_trace(
        get_memory_store(),
        employer.id,
        "job_polish",
        usage.model,
        usage.prompt_tokens,
        usage.completion_tokens,
        usage.latency_ms,
    )
    return {
        "polished_description": data["polished_description"],
        "suggested_skills": data["suggested_skills"],
        "ai_latency_ms": usage.latency_ms,
    }


@router.post("", status_code=201)
async def create_job(
    body: JobCreateRequest,
    employer: AuthenticatedEmployer = Depends(require_csrf_safe_mutation),
):
    require_role(employer, "owner", "recruiter")
    store = get_memory_store()

    if employer.plan_tier == "free_pilot":
        active_count = sum(
            1
            for j in store.jobs.values()
            if j["employer_id"] == employer.id and j["is_active"]
        )
        if active_count >= 1:
            raise ApiHttpError(
                402,
                "Free Pilot allows 1 active job post at a time. Upgrade to Veltrix Pro or pause an existing job.",
            )

    skills = _normalize_skills(body.required_skills)
    if not skills:
        raise ApiHttpError(400, "Provide at least one required technical skill.")

    safe_calendly = _validate_optional_url(body.calendly_url, "Calendar booking URL")
    embed_input = f"{body.title.strip()} ({body.experience_level})\nSkills: {', '.join(skills)}\n{body.description.strip()}"
    vector, usage = generate_embedding(embed_input, "RETRIEVAL_DOCUMENT")

    new_job_id = str(uuid.uuid4())
    stored_job = {
        "id": new_job_id,
        "employer_id": employer.id,
        "company_name": employer.company_name,
        "title": body.title.strip(),
        "department": body.department.strip() or "Engineering",
        "experience_level": body.experience_level.strip() or "Mid-Senior",
        "location": body.location.strip() or "Remote",
        "salary_range": body.salary_range.strip() if body.salary_range else None,
        "employment_type": body.employment_type.strip() or "Full-time",
        "calendly_url": safe_calendly,
        "description": body.description.strip(),
        "required_skills": skills,
        "pass_threshold": max(50, min(90, body.pass_threshold)),
        "assessment_minutes": max(5, min(30, body.assessment_minutes)),
        "is_active": True,
        "created_at": utc_now_iso(),
        "job_embedding": vector,
    }
    store.jobs[new_job_id] = stored_job
    record_memory_trace(
        store,
        employer.id,
        "job_embedding",
        usage.model,
        usage.prompt_tokens,
        usage.completion_tokens,
        usage.latency_ms,
    )
    record_audit_event(
        store,
        employer.id,
        employer.actor_email,
        employer.role,
        "job.created",
        "job",
        f"Published {stored_job['title']} pipeline ({stored_job['pass_threshold']}+ gate, {stored_job['assessment_minutes']}m check).",
        new_job_id,
    )
    return _serialize_employer_job(stored_job)


@router.patch("/{job_id}")
async def update_job(
    job_id: str,
    body: JobUpdateRequest,
    employer: AuthenticatedEmployer = Depends(require_csrf_safe_mutation),
):
    require_role(employer, "owner", "recruiter")
    store = get_memory_store()
    existing = _require_job_owner(job_id, employer.id)

    if body.is_active is True and not existing["is_active"] and employer.plan_tier == "free_pilot":
        other_active = sum(
            1
            for j in store.jobs.values()
            if j["employer_id"] == employer.id and j["is_active"] and j["id"] != job_id
        )
        if other_active >= 1:
            raise ApiHttpError(
                402,
                "Free Pilot supports 1 active job at a time. Pause another job or upgrade to Veltrix Pro.",
            )

    if body.title is not None:
        if len(body.title.strip()) < 2:
            raise ApiHttpError(400, "Job title must be at least 2 characters.")
        existing["title"] = body.title.strip()
    if body.description is not None:
        if len(body.description.strip()) < 30:
            raise ApiHttpError(400, "Job description must be at least 30 characters.")
        existing["description"] = body.description.strip()
    if body.is_active is not None:
        existing["is_active"] = body.is_active
    if body.department is not None and body.department.strip():
        existing["department"] = body.department.strip()
    if body.experience_level is not None and body.experience_level.strip():
        existing["experience_level"] = body.experience_level.strip()
    if body.location is not None and body.location.strip():
        existing["location"] = body.location.strip()
    if body.salary_range is not None:
        existing["salary_range"] = body.salary_range.strip() or None
    if body.employment_type is not None and body.employment_type.strip():
        existing["employment_type"] = body.employment_type.strip()
    if body.calendly_url is not None:
        existing["calendly_url"] = _validate_optional_url(
            body.calendly_url, "Calendar booking URL"
        )
    if body.required_skills is not None:
        normalized = _normalize_skills(body.required_skills)
        if not normalized:
            raise ApiHttpError(400, "Provide at least one required technical skill.")
        existing["required_skills"] = normalized
    if body.pass_threshold is not None:
        existing["pass_threshold"] = max(50, min(90, int(body.pass_threshold)))
    if body.assessment_minutes is not None:
        existing["assessment_minutes"] = max(5, min(30, int(body.assessment_minutes)))

    if any(
        val is not None
        for val in (body.title, body.experience_level, body.required_skills, body.description)
    ):
        embed_input = f"{existing['title']} ({existing['experience_level']})\nSkills: {', '.join(existing['required_skills'])}\n{existing['description']}"
        vec, _ = generate_embedding(embed_input, "RETRIEVAL_DOCUMENT")
        existing["job_embedding"] = vec

    record_audit_event(
        store,
        employer.id,
        employer.actor_email,
        employer.role,
        "job.updated",
        "job",
        f"Updated {existing['title']} ({'Active' if existing['is_active'] else 'Paused'}).",
        job_id,
    )
    return _serialize_employer_job(existing)


@router.delete("/{job_id}", status_code=204)
async def delete_job(
    job_id: str,
    employer: AuthenticatedEmployer = Depends(require_csrf_safe_mutation),
):
    require_role(employer, "owner", "recruiter")
    store = get_memory_store()
    existing = _require_job_owner(job_id, employer.id)
    store.jobs.pop(job_id, None)
    for app_id in [aid for aid, a in store.applications.items() if a["job_id"] == job_id]:
        store.applications.pop(app_id, None)
        store.assessments.pop(app_id, None)
        store.notes.pop(app_id, None)
    record_audit_event(
        store,
        employer.id,
        employer.actor_email,
        employer.role,
        "job.deleted",
        "job",
        f"Archived and removed {existing['title']} pipeline.",
        job_id,
    )
    return Response(status_code=204)


@router.get("/{job_id}/leaderboard")
async def get_job_leaderboard(
    job_id: str,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    store = get_memory_store()
    job = _require_job_owner(job_id, employer.id)
    apps = [a for a in store.applications.values() if a["job_id"] == job_id]
    apps.sort(key=lambda a: a["final_score"], reverse=True)
    candidates = [
        to_leaderboard_candidate(a, store.assessments.get(a["id"])) for a in apps
    ]
    gate = float(job.get("pass_threshold", PASS_GATE_THRESHOLD))
    passed_gate = sum(1 for c in candidates if c["match_score"] >= gate)
    completed_ver = sum(1 for c in candidates if c["assessment_status"] == "graded")
    shortlisted = sum(1 for c in candidates if c["stage"] == "Shortlisted")
    avg_final = round(
        sum(c["final_score"] for c in candidates) / len(candidates), 1
    ) if candidates else 0.0

    return {
        "job_id": job["id"],
        "job_title": job["title"],
        "company_name": job["company_name"],
        "summary": {
            "total_applied": len(candidates),
            "passed_cv_gate": passed_gate,
            "completed_verification": completed_ver,
            "shortlisted_count": shortlisted,
            "avg_final_score": avg_final,
        },
        "candidates": candidates,
    }


@router.post("/{job_id}/semantic-search")
async def semantic_search_candidates(
    job_id: str,
    body: SemanticSearchRequest,
    employer: AuthenticatedEmployer = Depends(require_csrf_safe_mutation),
):
    store = get_memory_store()
    _require_job_owner(job_id, employer.id)
    query_vec, usage = generate_embedding(body.query.strip(), "RETRIEVAL_QUERY")
    record_memory_trace(
        store,
        employer.id,
        "semantic_search",
        usage.model,
        usage.prompt_tokens,
        usage.completion_tokens,
        usage.latency_ms,
    )
    matches = []
    for app in store.applications.values():
        if app["job_id"] != job_id:
            continue
        sim = round(max(0.0, cosine_similarity(query_vec, app["resume_embedding"])) * 100.0, 1)
        matches.append(
            {
                "application_id": app["id"],
                "candidate_name": app["candidate_name"],
                "candidate_email": app["candidate_email"],
                "stage": app["stage"],
                "query_similarity": sim,
                "match_score": app["match_score"],
                "technical_score": app["technical_score"],
                "final_score": app["final_score"],
            }
        )
    matches.sort(key=lambda m: (m["query_similarity"], m["final_score"]), reverse=True)
    return matches[: body.limit]


@router.get("/{job_id}/export.csv")
async def export_job_csv(
    job_id: str,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    board = await get_job_leaderboard(job_id, employer)
    header = ",".join(
        escape_csv_cell(col)
        for col in [
            "Candidate Name",
            "Email",
            "Stage",
            "Final Score",
            "CV Match Score",
            "Live Technical Score",
            "Semantic Similarity %",
            "Years Experience",
            "Tab Switches",
            "Paste Bursts",
            "Overtime Flagged",
            "Core Skills",
        ]
    )
    lines = [header]
    for c in board["candidates"]:
        row = [
            c["candidate_name"],
            c["candidate_email"],
            c["stage"],
            c["final_score"],
            c["match_score"],
            c["technical_score"],
            c["semantic_similarity"],
            c["years_of_experience"],
            c["tab_switches"],
            c["paste_burst_count"],
            c["overtime_flagged"],
            ", ".join(c["extracted_skills"]),
        ]
        lines.append(",".join(escape_csv_cell(cell) for cell in row))
    filename = f"veltrixhire-{job_id[:8]}-candidates.csv"
    return Response(
        content="\n".join(lines),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
