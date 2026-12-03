from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.security import (
    AuthenticatedEmployer,
    get_current_employer,
    get_supabase_admin,
    require_job_owner,
    require_role,
)
from app.schemas.job_schema import (
    EmployerJobResponse,
    JobCreateRequest,
    JobPolishRequest,
    JobPolishResponse,
    JobUpdateRequest,
    PublicJobResponse,
)
from app.services.ai_service import polish_job_description
from app.services.demo_store import get_memory_store
from app.services.vector_service import generate_embedding

router = APIRouter(tags=["jobs"])


def _normalize_skills(skills: list[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for raw in skills:
        cleaned = raw.strip()
        if cleaned and cleaned.lower() not in seen:
            seen.add(cleaned.lower())
            out.append(cleaned)
    return out


def _record_trace(
    supabase: object,
    employer_id: str,
    operation: str,
    model: str,
    prompt_tokens: int,
    completion_tokens: int,
    latency_ms: int,
    job_id: str | None = None,
) -> None:
    try:
        total = prompt_tokens + completion_tokens
        cost = round((prompt_tokens * 0.075 + completion_tokens * 0.3) / 1_000_000, 6)
        supabase.table("ai_traces").insert(  # type: ignore[attr-defined]
            {
                "employer_id": employer_id,
                "job_id": job_id,
                "operation": operation,
                "model": model,
                "prompt_tokens": prompt_tokens,
                "completion_tokens": completion_tokens,
                "total_tokens": total,
                "estimated_cost_usd": cost,
                "latency_ms": latency_ms,
                "status": "ok",
            }
        ).execute()
    except Exception:
        pass


@router.get("/public/jobs", response_model=list[PublicJobResponse])
def list_public_jobs(
    q: str | None = Query(default=None),
    location: str | None = Query(default=None),
):
    q_lower = (q or "").strip().lower()
    loc_lower = (location or "").strip().lower()
    supabase = get_supabase_admin()

    if supabase is not None:
        rows = (
            supabase.table("jobs")
            .select(
                "id, company_name, title, department, experience_level, location, salary_range, employment_type, description, required_skills, is_active, created_at"
            )
            .eq("is_active", True)
            .order("created_at", desc=True)
            .limit(50)
            .execute()
            .data
            or []
        )
    else:
        store = get_memory_store()
        rows = sorted(
            [j for j in store.jobs.values() if j.get("is_active")],
            key=lambda item: str(item.get("created_at", "")),
            reverse=True,
        )

    results: list[PublicJobResponse] = []
    for row in rows:
        skills = row.get("required_skills") or []
        if q_lower:
            haystack = " ".join(
                [
                    str(row.get("title", "")),
                    str(row.get("company_name", "")),
                    str(row.get("description", "")),
                    " ".join(skills),
                ]
            ).lower()
            if q_lower not in haystack:
                continue
        if loc_lower and loc_lower not in str(row.get("location", "")).lower():
            continue
        results.append(
            PublicJobResponse(
                id=str(row["id"]),
                company_name=str(row["company_name"]),
                title=str(row["title"]),
                department=str(row["department"]),
                experience_level=str(row["experience_level"]),
                location=str(row["location"]),
                salary_range=row.get("salary_range"),
                employment_type=str(row["employment_type"]),
                description=str(row["description"]),
                required_skills=list(skills),
                is_active=bool(row["is_active"]),
                created_at=str(row["created_at"]),
            )
        )
    return results


@router.get("/public/jobs/{job_id}", response_model=PublicJobResponse)
def get_public_job(job_id: str):
    supabase = get_supabase_admin()
    if supabase is not None:
        row = (
            supabase.table("jobs")
            .select(
                "id, company_name, title, department, experience_level, location, salary_range, employment_type, description, required_skills, is_active, created_at"
            )
            .eq("id", job_id)
            .eq("is_active", True)
            .maybe_single()
            .execute()
            .data
        )
    else:
        store = get_memory_store()
        candidate = store.jobs.get(job_id)
        row = candidate if candidate and candidate.get("is_active") else None

    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="This job posting was not found or is no longer accepting applications.",
        )

    return PublicJobResponse(
        id=str(row["id"]),
        company_name=str(row["company_name"]),
        title=str(row["title"]),
        department=str(row["department"]),
        experience_level=str(row["experience_level"]),
        location=str(row["location"]),
        salary_range=row.get("salary_range"),
        employment_type=str(row["employment_type"]),
        description=str(row["description"]),
        required_skills=list(row.get("required_skills") or []),
        is_active=bool(row["is_active"]),
        created_at=str(row["created_at"]),
    )


@router.post("/jobs/polish", response_model=JobPolishResponse)
def polish_job(
    payload: JobPolishRequest,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    require_role(employer, "owner", "recruiter")
    supabase = get_supabase_admin()
    data, usage = polish_job_description(
        title=payload.title.strip(),
        rough_bullets=payload.rough_bullets.strip(),
        experience_level=payload.experience_level,
        required_skills=_normalize_skills(payload.required_skills),
    )
    if supabase is not None:
        _record_trace(
            supabase,
            employer.id,
            "job_polish",
            usage.model,
            usage.prompt_tokens,
            usage.completion_tokens,
            usage.latency_ms,
        )
    return JobPolishResponse(
        polished_description=data.polished_description,
        suggested_skills=data.suggested_skills,
        ai_latency_ms=usage.latency_ms,
    )


@router.get("/jobs", response_model=list[EmployerJobResponse])
def list_employer_jobs(employer: AuthenticatedEmployer = Depends(get_current_employer)):
    supabase = get_supabase_admin()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    job_rows = (
        supabase.table("jobs")
        .select(
            "id, employer_id, company_name, title, department, experience_level, location, salary_range, employment_type, calendly_url, description, required_skills, is_active, created_at"
        )
        .eq("employer_id", employer.id)
        .order("created_at", desc=True)
        .execute()
        .data
        or []
    )
    if not job_rows:
        return []

    job_ids = [str(j["id"]) for j in job_rows]
    app_rows = (
        supabase.table("applications")
        .select("job_id, match_score")
        .in_("job_id", job_ids)
        .execute()
        .data
        or []
    )
    total_counts: dict[str, int] = {}
    qualified_counts: dict[str, int] = {}
    for app in app_rows:
        jid = str(app["job_id"])
        total_counts[jid] = total_counts.get(jid, 0) + 1
        if float(app.get("match_score") or 0) >= 70.0:
            qualified_counts[jid] = qualified_counts.get(jid, 0) + 1

    return [
        EmployerJobResponse(
            id=str(row["id"]),
            employer_id=str(row["employer_id"]),
            company_name=str(row["company_name"]),
            title=str(row["title"]),
            department=str(row["department"]),
            experience_level=str(row["experience_level"]),
            location=str(row["location"]),
            salary_range=row.get("salary_range"),
            employment_type=str(row["employment_type"]),
            calendly_url=row.get("calendly_url"),
            description=str(row["description"]),
            required_skills=list(row.get("required_skills") or []),
            is_active=bool(row["is_active"]),
            applicant_count=total_counts.get(str(row["id"]), 0),
            qualified_count=qualified_counts.get(str(row["id"]), 0),
            created_at=str(row["created_at"]),
        )
        for row in job_rows
    ]


@router.post("/jobs", response_model=EmployerJobResponse, status_code=status.HTTP_201_CREATED)
def create_job(
    payload: JobCreateRequest,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    require_role(employer, "owner", "recruiter")
    supabase = get_supabase_admin()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    if employer.plan_tier == "free_pilot":
        active_jobs = (
            supabase.table("jobs")
            .select("id")
            .eq("employer_id", employer.id)
            .eq("is_active", True)
            .execute()
            .data
            or []
        )
        if active_jobs:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail="Free Pilot allows 1 active job post at a time. Upgrade to Veltrix Pro or pause an existing job to publish another.",
            )

    skills = _normalize_skills(payload.required_skills)
    if not skills:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Provide at least one skill.")

    embed_input = f"{payload.title.strip()} ({payload.experience_level.strip()})\nSkills: {', '.join(skills)}\n{payload.description.strip()}"
    job_vec, usage = generate_embedding(embed_input, "RETRIEVAL_DOCUMENT")

    ins = (
        supabase.table("jobs")
        .insert(
            {
                "employer_id": employer.id,
                "company_name": employer.company_name,
                "title": payload.title.strip(),
                "department": payload.department.strip() or "Engineering",
                "experience_level": payload.experience_level.strip() or "Mid-Senior",
                "location": payload.location.strip() or "Remote",
                "salary_range": payload.salary_range.strip() if payload.salary_range else None,
                "employment_type": payload.employment_type.strip() or "Full-time",
                "calendly_url": payload.calendly_url.strip() if payload.calendly_url else None,
                "description": payload.description.strip(),
                "required_skills": skills,
                "job_embedding": job_vec,
                "is_active": True,
            }
        )
        .execute()
    )
    row = (ins.data or [None])[0]
    if not row:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Failed to create job.")

    _record_trace(
        supabase,
        employer.id,
        "job_embedding",
        usage.model,
        usage.prompt_tokens,
        usage.completion_tokens,
        usage.latency_ms,
        job_id=str(row["id"]),
    )
    return EmployerJobResponse(
        id=str(row["id"]),
        employer_id=str(row["employer_id"]),
        company_name=str(row["company_name"]),
        title=str(row["title"]),
        department=str(row["department"]),
        experience_level=str(row["experience_level"]),
        location=str(row["location"]),
        salary_range=row.get("salary_range"),
        employment_type=str(row["employment_type"]),
        calendly_url=row.get("calendly_url"),
        description=str(row["description"]),
        required_skills=list(row.get("required_skills") or []),
        is_active=bool(row["is_active"]),
        applicant_count=0,
        qualified_count=0,
        created_at=str(row["created_at"]),
    )


@router.patch("/jobs/{job_id}", response_model=EmployerJobResponse)
def update_job(
    job_id: str,
    payload: JobUpdateRequest,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    require_role(employer, "owner", "recruiter")
    supabase = get_supabase_admin()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    existing = require_job_owner(supabase, job_id, employer.id)
    if payload.is_active is True and not existing.get("is_active") and employer.plan_tier == "free_pilot":
        other_active = (
            supabase.table("jobs")
            .select("id")
            .eq("employer_id", employer.id)
            .eq("is_active", True)
            .neq("id", job_id)
            .execute()
            .data
            or []
        )
        if other_active:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail="Free Pilot supports 1 active job at a time. Pause another job or upgrade to Veltrix Pro.",
            )

    updates: dict[str, object] = {}
    if payload.is_active is not None:
        updates["is_active"] = payload.is_active
    if payload.title is not None:
        updates["title"] = payload.title.strip()
    if payload.location is not None:
        updates["location"] = payload.location.strip()
    if payload.salary_range is not None:
        updates["salary_range"] = payload.salary_range.strip() or None
    if payload.calendly_url is not None:
        updates["calendly_url"] = payload.calendly_url.strip() or None

    updated = existing
    if updates:
        res = supabase.table("jobs").update(updates).eq("id", job_id).execute()
        if res.data:
            updated = res.data[0]

    return EmployerJobResponse(
        id=str(updated["id"]),
        employer_id=str(updated["employer_id"]),
        company_name=str(updated["company_name"]),
        title=str(updated["title"]),
        department=str(updated["department"]),
        experience_level=str(updated["experience_level"]),
        location=str(updated["location"]),
        salary_range=updated.get("salary_range"),
        employment_type=str(updated["employment_type"]),
        calendly_url=updated.get("calendly_url"),
        description=str(updated["description"]),
        required_skills=list(updated.get("required_skills") or []),
        is_active=bool(updated["is_active"]),
        applicant_count=0,
        qualified_count=0,
        created_at=str(updated["created_at"]),
    )
