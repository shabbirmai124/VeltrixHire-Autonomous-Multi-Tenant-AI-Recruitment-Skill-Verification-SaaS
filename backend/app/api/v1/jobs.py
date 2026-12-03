from collections import defaultdict
import csv
from io import StringIO
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from supabase import Client

from app.core.auth import (
    AuthenticatedEmployer,
    get_current_employer,
    require_job_owner,
    require_roles,
)
from app.core.clients import get_supabase_admin_client
from app.core.config import get_settings
from app.core.rate_limit import rate_limit
from app.schemas.applications import (
    LeaderboardCandidate,
    LeaderboardResponse,
    LeaderboardSummary,
    QuestionEvaluationSummary,
)
from app.schemas.jobs import (
    EmployerJobResponse,
    JobCreateRequest,
    JobPolishRequest,
    JobPolishResponse,
    JobUpdateRequest,
    PublicJobResponse,
    SemanticSearchMatch,
    SemanticSearchRequest,
)
from app.services.gemini_engine import AIEngineProtocol, get_ai_engine
from app.services.observability import emit_langfuse_trace, record_ai_trace
from app.services.vector_ranker import cosine_similarity, parse_pgvector

router = APIRouter(tags=["jobs"])
settings = get_settings()


def _normalize_skills(skills: list[str]) -> list[str]:
    seen: set[str] = set()
    cleaned: list[str] = []
    for raw in skills:
        skill = raw.strip()
        if skill and skill.lower() not in seen:
            seen.add(skill.lower())
            cleaned.append(skill)
    return cleaned


def _extract_usage(ai_engine: AIEngineProtocol, default_model: str) -> tuple[str, int, int]:
    usage = getattr(ai_engine, "last_usage", None) or {}
    return (
        str(usage.get("model") or default_model),
        int(usage.get("prompt_tokens") or 0),
        int(usage.get("completion_tokens") or 0),
    )


@router.post(
    "/jobs/polish",
    response_model=JobPolishResponse,
    dependencies=[Depends(rate_limit("ai_polish", settings.rate_limit_ai_per_minute))],
)
async def polish_job_description(
    payload: JobPolishRequest,
    background_tasks: BackgroundTasks,
    employer: AuthenticatedEmployer = Depends(require_roles("owner", "recruiter")),
    supabase: Client = Depends(get_supabase_admin_client),
    ai_engine: AIEngineProtocol = Depends(get_ai_engine),
) -> JobPolishResponse:
    """Turn 3 rough hiring bullet points into a structured role description via Gemini."""
    result, latency_ms = ai_engine.polish_job_description(
        title=payload.title,
        rough_bullets=payload.rough_bullets,
        experience_level=payload.experience_level,
        required_skills=_normalize_skills(payload.required_skills),
    )
    model, p_tok, c_tok = _extract_usage(ai_engine, settings.gemini_flash_model)
    record_ai_trace(
        supabase,
        employer_id=employer.id,
        operation="job_polish",
        model=model,
        prompt_tokens=p_tok,
        completion_tokens=c_tok,
        latency_ms=latency_ms,
    )
    background_tasks.add_task(
        emit_langfuse_trace,
        settings,
        f"polish-{employer.id}",
        "job_polish",
        model,
        p_tok,
        c_tok,
        latency_ms,
        {"employer_id": employer.id},
    )
    return JobPolishResponse(
        polished_description=result.polished_description,
        suggested_skills=result.suggested_skills,
        ai_latency_ms=latency_ms,
    )


@router.post("/jobs", response_model=EmployerJobResponse, status_code=status.HTTP_201_CREATED)
async def create_job(
    payload: JobCreateRequest,
    employer: AuthenticatedEmployer = Depends(require_roles("owner", "recruiter")),
    supabase: Client = Depends(get_supabase_admin_client),
    ai_engine: AIEngineProtocol = Depends(get_ai_engine),
) -> EmployerJobResponse:
    """Create a job post, enforce Free Pilot active-job quota, and save 768-dim vector."""
    if employer.plan_tier == "free_pilot":
        active_res = (
            supabase.table("jobs")
            .select("id")
            .eq("employer_id", employer.id)
            .eq("is_active", True)
            .execute()
        )
        if active_res.data and len(active_res.data) >= 1:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=(
                    "Free Pilot allows 1 active job post at a time. Upgrade to Veltrix Pro "
                    "or pause an existing job to publish another."
                ),
            )

    skills = _normalize_skills(payload.required_skills)
    if not skills:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide at least one required technical skill.",
        )

    embed_input = f"{payload.title} ({payload.experience_level})\nSkills: {', '.join(skills)}\n{payload.description}"
    job_embedding, embed_ms = ai_engine.generate_embedding(
        embed_input, task_type="RETRIEVAL_DOCUMENT"
    )
    model, p_tok, c_tok = _extract_usage(ai_engine, settings.gemini_embedding_model)

    insert_payload = {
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
        "job_embedding": job_embedding,
        "is_active": True,
    }
    res = supabase.table("jobs").insert(insert_payload).execute()
    row = res.data[0]
    record_ai_trace(
        supabase,
        employer_id=employer.id,
        job_id=str(row["id"]),
        operation="job_embedding",
        model=model,
        prompt_tokens=p_tok,
        completion_tokens=c_tok,
        latency_ms=embed_ms,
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
        created_at=row["created_at"],
    )


@router.get("/jobs", response_model=list[EmployerJobResponse])
async def list_employer_jobs(
    employer: AuthenticatedEmployer = Depends(get_current_employer),
    supabase: Client = Depends(get_supabase_admin_client),
) -> list[EmployerJobResponse]:
    """List jobs belonging strictly to the authenticated workspace with applicant counts."""
    jobs_res = (
        supabase.table("jobs")
        .select(
            "id, employer_id, company_name, title, department, experience_level, "
            "location, salary_range, employment_type, calendly_url, description, "
            "required_skills, is_active, created_at"
        )
        .eq("employer_id", employer.id)
        .order("created_at", desc=True)
        .execute()
    )
    job_rows = jobs_res.data or []
    if not job_rows:
        return []

    job_ids = [str(j["id"]) for j in job_rows]
    apps_res = (
        supabase.table("applications")
        .select("job_id, match_score")
        .in_("job_id", job_ids)
        .execute()
    )

    total_counts: dict[str, int] = defaultdict(int)
    qualified_counts: dict[str, int] = defaultdict(int)
    for app in apps_res.data or []:
        jid = str(app["job_id"])
        total_counts[jid] += 1
        if float(app.get("match_score") or 0.0) >= 70.0:
            qualified_counts[jid] += 1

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
            applicant_count=total_counts[str(row["id"])],
            qualified_count=qualified_counts[str(row["id"])],
            created_at=row["created_at"],
        )
        for row in job_rows
    ]


@router.patch("/jobs/{job_id}", response_model=EmployerJobResponse)
async def update_employer_job(
    job_id: str,
    payload: JobUpdateRequest,
    employer: AuthenticatedEmployer = Depends(require_roles("owner", "recruiter")),
    supabase: Client = Depends(get_supabase_admin_client),
) -> EmployerJobResponse:
    """Update job metadata or active state with multi-tenant ownership check."""
    existing = require_job_owner(supabase, job_id, employer.id)

    if payload.is_active is True and not existing["is_active"] and employer.plan_tier == "free_pilot":
        active_res = (
            supabase.table("jobs")
            .select("id")
            .eq("employer_id", employer.id)
            .eq("is_active", True)
            .neq("id", job_id)
            .execute()
        )
        if active_res.data and len(active_res.data) >= 1:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail="Free Pilot supports 1 active job at a time. Pause another job or upgrade to Veltrix Pro.",
            )

    updates: dict = {}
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

    if updates:
        res = supabase.table("jobs").update(updates).eq("id", job_id).execute()
        updated = res.data[0]
    else:
        updated = existing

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
        created_at=updated["created_at"],
    )


@router.get("/jobs/{job_id}/leaderboard", response_model=LeaderboardResponse)
async def get_job_leaderboard(
    job_id: str,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
    supabase: Client = Depends(get_supabase_admin_client),
) -> LeaderboardResponse:
    """Return ranked candidate leaderboard and full AI evaluations for owned job."""
    job = require_job_owner(supabase, job_id, employer.id)

    apps_res = (
        supabase.table("applications")
        .select(
            "id, candidate_name, candidate_email, linkedin_github_url, "
            "years_of_experience, strongest_project, education, extracted_skills, "
            "semantic_similarity, rubric_score, match_score, technical_score, final_score, "
            "matched_strengths, missing_gaps, ai_reasoning_summary, ai_latency_ms, stage, "
            "resume_storage_path, created_at"
        )
        .eq("job_id", job_id)
        .order("final_score", desc=True)
        .execute()
    )
    app_rows = apps_res.data or []
    app_ids = [str(a["id"]) for a in app_rows]

    assessment_map: dict[str, dict] = {}
    if app_ids:
        assess_res = (
            supabase.table("assessments")
            .select(
                "application_id, questions, answers, question_evaluations, "
                "tab_switches, paste_burst_count, overtime_flagged, time_taken_seconds, "
                "grading_feedback, status"
            )
            .in_("application_id", app_ids)
            .execute()
        )
        for row in assess_res.data or []:
            assessment_map[str(row["application_id"])] = row

    candidates: list[LeaderboardCandidate] = []
    for app in app_rows:
        app_id = str(app["id"])
        assess = assessment_map.get(app_id)
        q_evals: list[QuestionEvaluationSummary] = []

        if assess:
            questions_by_id = {
                int(q.get("id", 0)): str(q.get("question", ""))
                for q in (assess.get("questions") or [])
            }
            answers_by_id = {
                int(a.get("question_id", 0)): str(a.get("answer", ""))
                for a in (assess.get("answers") or [])
            }
            for ev in assess.get("question_evaluations") or []:
                qid = int(ev.get("question_id", 0))
                q_evals.append(
                    QuestionEvaluationSummary(
                        question_id=qid,
                        question=questions_by_id.get(qid, f"Question {qid}"),
                        answer=answers_by_id.get(qid, ""),
                        score=float(ev.get("score") or 0.0),
                        critique=str(ev.get("critique") or ""),
                    )
                )

        candidates.append(
            LeaderboardCandidate(
                id=app_id,
                candidate_name=str(app["candidate_name"]),
                candidate_email=str(app["candidate_email"]),
                linkedin_github_url=app.get("linkedin_github_url"),
                years_of_experience=float(app.get("years_of_experience") or 0.0),
                strongest_project=app.get("strongest_project"),
                education=app.get("education"),
                extracted_skills=list(app.get("extracted_skills") or []),
                semantic_similarity=float(app.get("semantic_similarity") or 0.0),
                rubric_score=float(app.get("rubric_score") or 0.0),
                match_score=float(app.get("match_score") or 0.0),
                technical_score=float(app.get("technical_score") or 0.0),
                final_score=float(app.get("final_score") or 0.0),
                matched_strengths=list(app.get("matched_strengths") or []),
                missing_gaps=list(app.get("missing_gaps") or []),
                ai_reasoning_summary=app.get("ai_reasoning_summary"),
                ai_latency_ms=int(app.get("ai_latency_ms") or 0),
                stage=app["stage"],
                has_resume_pdf=bool(app.get("resume_storage_path")),
                assessment_status=assess.get("status") if assess else None,
                tab_switches=int(assess.get("tab_switches") or 0) if assess else 0,
                paste_burst_count=int(assess.get("paste_burst_count") or 0) if assess else 0,
                overtime_flagged=bool(assess.get("overtime_flagged")) if assess else False,
                time_taken_seconds=assess.get("time_taken_seconds") if assess else None,
                grading_feedback=assess.get("grading_feedback") if assess else None,
                question_evaluations=q_evals,
                created_at=app["created_at"],
            )
        )

    passed_gate = sum(1 for c in candidates if c.match_score >= 70.0)
    completed_ver = sum(1 for c in candidates if c.assessment_status == "graded")
    shortlisted = sum(1 for c in candidates if c.stage == "Shortlisted")
    avg_score = (
        round(sum(c.final_score for c in candidates) / len(candidates), 1)
        if candidates
        else 0.0
    )

    return LeaderboardResponse(
        job_id=str(job["id"]),
        job_title=str(job["title"]),
        company_name=str(job["company_name"]),
        summary=LeaderboardSummary(
            total_applied=len(candidates),
            passed_cv_gate=passed_gate,
            completed_verification=completed_ver,
            shortlisted_count=shortlisted,
            avg_final_score=avg_score,
        ),
        candidates=candidates,
    )


@router.post("/jobs/{job_id}/semantic-search", response_model=list[SemanticSearchMatch])
async def semantic_search_candidates(
    job_id: str,
    payload: SemanticSearchRequest,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
    supabase: Client = Depends(get_supabase_admin_client),
    ai_engine: AIEngineProtocol = Depends(get_ai_engine),
) -> list[SemanticSearchMatch]:
    """Run semantic vector search across a job's candidates using a recruiter query."""
    require_job_owner(supabase, job_id, employer.id)

    query_vec, latency_ms = ai_engine.generate_embedding(
        payload.query.strip(), task_type="RETRIEVAL_QUERY"
    )
    model, p_tok, c_tok = _extract_usage(ai_engine, settings.gemini_embedding_model)
    record_ai_trace(
        supabase,
        employer_id=employer.id,
        job_id=job_id,
        operation="semantic_search",
        model=model,
        prompt_tokens=p_tok,
        completion_tokens=c_tok,
        latency_ms=latency_ms,
    )

    apps_res = (
        supabase.table("applications")
        .select(
            "id, candidate_name, candidate_email, stage, resume_embedding, "
            "match_score, technical_score, final_score"
        )
        .eq("job_id", job_id)
        .execute()
    )
    matches: list[SemanticSearchMatch] = []
    for row in apps_res.data or []:
        emb = parse_pgvector(row.get("resume_embedding"))
        sim = round(max(0.0, cosine_similarity(query_vec, emb)) * 100.0, 1) if emb else 0.0
        matches.append(
            SemanticSearchMatch(
                application_id=str(row["id"]),
                candidate_name=str(row["candidate_name"]),
                candidate_email=str(row["candidate_email"]),
                stage=str(row["stage"]),
                query_similarity=sim,
                match_score=float(row.get("match_score") or 0.0),
                technical_score=float(row.get("technical_score") or 0.0),
                final_score=float(row.get("final_score") or 0.0),
            )
        )

    matches.sort(key=lambda item: (item.query_similarity, item.final_score), reverse=True)
    return matches[: payload.limit]


@router.get("/jobs/{job_id}/export.csv")
async def export_job_candidates_csv(
    job_id: str,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
    supabase: Client = Depends(get_supabase_admin_client),
) -> StreamingResponse:
    """Export ranked talent leaderboard for an owned job as downloadable CSV."""
    board = await get_job_leaderboard(job_id=job_id, employer=employer, supabase=supabase)

    buf = StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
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
    for c in board.candidates:
        writer.writerow(
            [
                c.candidate_name,
                c.candidate_email,
                c.stage,
                c.final_score,
                c.match_score,
                c.technical_score,
                c.semantic_similarity,
                c.years_of_experience,
                c.tab_switches,
                c.paste_burst_count,
                c.overtime_flagged,
                ", ".join(c.extracted_skills),
            ]
        )

    buf.seek(0)
    filename = f"veltrixhire-{job_id[:8]}-candidates.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/public/jobs", response_model=list[PublicJobResponse])
async def list_public_jobs(
    q: Optional[str] = Query(default=None, max_length=120),
    location: Optional[str] = Query(default=None, max_length=80),
    supabase: Client = Depends(get_supabase_admin_client),
) -> list[PublicJobResponse]:
    """List active open roles for candidates with optional keyword/location search."""
    res = (
        supabase.table("jobs")
        .select(
            "id, company_name, title, department, experience_level, location, "
            "salary_range, employment_type, description, required_skills, is_active, created_at"
        )
        .eq("is_active", True)
        .order("created_at", desc=True)
        .limit(50)
        .execute()
    )
    q_lower = (q or "").strip().lower()
    loc_lower = (location or "").strip().lower()

    results: list[PublicJobResponse] = []
    for row in res.data or []:
        if q_lower:
            haystack = " ".join(
                [
                    str(row.get("title") or ""),
                    str(row.get("company_name") or ""),
                    str(row.get("description") or ""),
                    " ".join(row.get("required_skills") or []),
                ]
            ).lower()
            if q_lower not in haystack:
                continue
        if loc_lower and loc_lower not in str(row.get("location") or "").lower():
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
                required_skills=list(row.get("required_skills") or []),
                is_active=bool(row["is_active"]),
                created_at=row["created_at"],
            )
        )
    return results


@router.get("/public/jobs/{job_id}", response_model=PublicJobResponse)
async def get_public_job(
    job_id: str,
    supabase: Client = Depends(get_supabase_admin_client),
) -> PublicJobResponse:
    """Return a single active public job post (omits vectors and employer private fields)."""
    res = (
        supabase.table("jobs")
        .select(
            "id, company_name, title, department, experience_level, location, "
            "salary_range, employment_type, description, required_skills, is_active, created_at"
        )
        .eq("id", job_id)
        .eq("is_active", True)
        .maybe_single()
        .execute()
    )
    row = res.data if res else None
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
        created_at=row["created_at"],
    )
