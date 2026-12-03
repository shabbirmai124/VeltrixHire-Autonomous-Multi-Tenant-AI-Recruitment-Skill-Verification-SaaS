from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status

from app.core.config import get_settings
from app.core.security import (
    AuthenticatedEmployer,
    get_current_employer,
    get_supabase_admin,
    require_job_owner,
    require_role,
)
from app.schemas.application_schema import (
    ApplicationApplyResponse,
    ApplicationNoteRequest,
    ApplicationNoteResponse,
    SemanticSearchMatch,
    SemanticSearchRequest,
    StageUpdateRequest,
)
from app.services.ai_service import evaluate_resume, generate_assessment_questions
from app.services.demo_store import get_memory_store
from app.services.pdf_service import ResumeValidationError, extract_resume_document
from app.services.vector_service import (
    compute_hybrid_match_score,
    cosine_similarity,
    generate_embedding,
    parse_pgvector,
)

router = APIRouter(tags=["applications"])
PASS_GATE_THRESHOLD = 70.0
ASSESSMENT_TIME_LIMIT_SECONDS = 720


@router.post("/jobs/{job_id}/apply", response_model=ApplicationApplyResponse, status_code=status.HTTP_201_CREATED)
async def apply_to_job(
    job_id: str,
    file: UploadFile = File(...),
    candidate_name: str = Form(default=""),
    candidate_email: str = Form(default=""),
    linkedin_github_url: str = Form(default=""),
):
    file_bytes = await file.read()
    try:
        extracted = extract_resume_document(file.filename, file.content_type, file_bytes)
    except ResumeValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    supabase = get_supabase_admin()
    settings = get_settings()

    if supabase is not None:
        job = supabase.table("jobs").select("*").eq("id", job_id).maybe_single().execute().data
        if not job or not job.get("is_active"):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found or currently paused.")

        emp_row = (
            supabase.table("employers")
            .select("id, company_name, plan_tier, screenings_used, max_screenings")
            .eq("id", job["employer_id"])
            .maybe_single()
            .execute()
            .data
        )
        if not emp_row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employer workspace not found.")

        screenings_used = int(emp_row.get("screenings_used") or 0)
        max_screenings = int(emp_row.get("max_screenings") or 15)
        if emp_row.get("plan_tier") == "free_pilot" and screenings_used >= max_screenings:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail="This employer's Free Pilot screening quota (15 candidates) has been reached. The employer must upgrade to Veltrix Pro to accept additional screenings.",
            )

        norm_email = candidate_email.strip().lower()
        if norm_email:
            dup = (
                supabase.table("applications")
                .select("id")
                .eq("job_id", job_id)
                .eq("candidate_email", norm_email)
                .maybe_single()
                .execute()
                .data
            )
            if dup:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="An application with this email has already been submitted for this role.",
                )

        eval_data, eval_usage = evaluate_resume(
            resume_text=extracted.raw_text,
            job_title=str(job["title"]),
            job_description=str(job["description"]),
            required_skills=list(job.get("required_skills") or []),
        )
        resolved_email = norm_email or eval_data.email.strip().lower()
        if not resolved_email or "@" not in resolved_email:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please enter your email address in the application form.",
            )

        resolved_name = candidate_name.strip() or eval_data.full_name.strip() or "Candidate"
        resume_vec, embed_usage = generate_embedding(extracted.raw_text, "RETRIEVAL_DOCUMENT")
        job_vec = parse_pgvector(job.get("job_embedding"))
        cos_sim = cosine_similarity(job_vec, resume_vec) if job_vec else 0.0
        similarity_pct, hybrid_match = compute_hybrid_match_score(eval_data.rubric_score, cos_sim)

        storage_path = f"{job_id}/{uuid.uuid4()}.{extracted.file_ext}"
        supabase.storage.from_(settings.supabase_storage_bucket).upload(
            storage_path,
            file_bytes,
            {"content-type": extracted.canonical_mime},
        )

        qualified = hybrid_match >= PASS_GATE_THRESHOLD
        stage = "Testing" if qualified else "Applied"
        total_latency = eval_usage.latency_ms + embed_usage.latency_ms

        questions_payload: list[dict[str, object]] = []
        if qualified:
            questions, q_usage = generate_assessment_questions(
                job_title=str(job["title"]),
                required_skills=list(job.get("required_skills") or []),
                strongest_project=eval_data.strongest_project,
                resume_text=extracted.raw_text,
            )
            questions_payload = [q.model_dump() for q in questions]
            total_latency += q_usage.latency_ms

        ins = (
            supabase.table("applications")
            .insert(
                {
                    "job_id": job_id,
                    "candidate_name": resolved_name,
                    "candidate_email": resolved_email,
                    "linkedin_github_url": linkedin_github_url.strip() or None,
                    "resume_storage_path": storage_path,
                    "resume_text": extracted.raw_text,
                    "years_of_experience": eval_data.years_of_experience,
                    "strongest_project": eval_data.strongest_project,
                    "education": eval_data.education,
                    "extracted_skills": eval_data.core_skills,
                    "resume_embedding": resume_vec,
                    "semantic_similarity": similarity_pct,
                    "rubric_score": eval_data.rubric_score,
                    "match_score": hybrid_match,
                    "matched_strengths": eval_data.matched_strengths,
                    "missing_gaps": eval_data.missing_gaps,
                    "ai_reasoning_summary": eval_data.reasoning_summary,
                    "ai_latency_ms": total_latency,
                    "technical_score": 0.0,
                    "final_score": round(0.4 * hybrid_match, 1),
                    "stage": stage,
                }
            )
            .execute()
        )
        app_row = (ins.data or [None])[0]
        if not app_row:
            raise HTTPException(status_code=500, detail="Could not save candidate application.")

        app_id = str(app_row["id"])
        if qualified:
            supabase.table("assessments").insert(
                {
                    "application_id": app_id,
                    "questions": questions_payload,
                    "time_limit_seconds": ASSESSMENT_TIME_LIMIT_SECONDS,
                    "status": "pending",
                }
            ).execute()

        supabase.table("employers").update({"screenings_used": screenings_used + 1}).eq(
            "id", job["employer_id"]
        ).execute()

        return ApplicationApplyResponse(
            application_id=app_id,
            job_id=job_id,
            candidate_name=resolved_name,
            stage=stage,  # type: ignore[arg-type]
            match_score=hybrid_match,
            semantic_similarity=similarity_pct,
            rubric_score=eval_data.rubric_score,
            matched_strengths=eval_data.matched_strengths,
            missing_gaps=eval_data.missing_gaps,
            qualified_for_assessment=qualified,
            assessment_url=f"/assessment/{app_id}" if qualified else None,
            ai_latency_ms=total_latency,
        )

    # In-memory mode (offline / automated test runs)
    store = get_memory_store()
    job = store.jobs.get(job_id)
    if not job or not job.get("is_active"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found or currently paused.")

    norm_email = candidate_email.strip().lower()
    if norm_email and any(
        a["job_id"] == job_id and a["candidate_email"].lower() == norm_email
        for a in store.applications.values()
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An application with this email has already been submitted for this role.",
        )

    eval_data, eval_usage = evaluate_resume(
        resume_text=extracted.raw_text,
        job_title=str(job["title"]),
        job_description=str(job["description"]),
        required_skills=list(job.get("required_skills") or []),
    )
    resolved_email = norm_email or eval_data.email.strip().lower()
    if not resolved_email or "@" not in resolved_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter your email address in the application form.",
        )

    resolved_name = candidate_name.strip() or eval_data.full_name.strip() or "Candidate"
    resume_vec, embed_usage = generate_embedding(extracted.raw_text, "RETRIEVAL_DOCUMENT")
    cos_sim = cosine_similarity(list(job["job_embedding"]), resume_vec)
    similarity_pct, hybrid_match = compute_hybrid_match_score(eval_data.rubric_score, cos_sim)
    qualified = hybrid_match >= PASS_GATE_THRESHOLD
    stage = "Testing" if qualified else "Applied"
    total_latency = eval_usage.latency_ms + embed_usage.latency_ms

    app_id = str(uuid.uuid4())
    questions_payload = []
    if qualified:
        questions, q_usage = generate_assessment_questions(
            job_title=str(job["title"]),
            required_skills=list(job.get("required_skills") or []),
            strongest_project=eval_data.strongest_project,
            resume_text=extracted.raw_text,
        )
        questions_payload = [q.model_dump() for q in questions]
        total_latency += q_usage.latency_ms

    now_iso = datetime.now(timezone.utc).isoformat()
    store.applications[app_id] = {
        "id": app_id,
        "job_id": job_id,
        "candidate_name": resolved_name,
        "candidate_email": resolved_email,
        "linkedin_github_url": linkedin_github_url.strip() or None,
        "resume_storage_path": None,
        "resume_text": extracted.raw_text,
        "years_of_experience": eval_data.years_of_experience,
        "strongest_project": eval_data.strongest_project,
        "education": eval_data.education,
        "extracted_skills": eval_data.core_skills,
        "resume_embedding": resume_vec,
        "semantic_similarity": similarity_pct,
        "rubric_score": eval_data.rubric_score,
        "match_score": hybrid_match,
        "technical_score": 0.0,
        "final_score": round(0.4 * hybrid_match, 1),
        "matched_strengths": eval_data.matched_strengths,
        "missing_gaps": eval_data.missing_gaps,
        "ai_reasoning_summary": eval_data.reasoning_summary,
        "ai_latency_ms": total_latency,
        "stage": stage,
        "has_resume_pdf": False,
        "created_at": now_iso,
    }
    if qualified:
        store.assessments[app_id] = {
            "application_id": app_id,
            "questions": questions_payload,
            "answers": [],
            "question_evaluations": [],
            "sandbox_language": "python",
            "sandbox_code": None,
            "sandbox_output": None,
            "assessment_started_at": None,
            "submitted_at": None,
            "time_limit_seconds": ASSESSMENT_TIME_LIMIT_SECONDS,
            "time_taken_seconds": None,
            "tab_switches": 0,
            "paste_burst_count": 0,
            "overtime_flagged": False,
            "technical_score": 0.0,
            "grading_feedback": None,
            "status": "pending",
        }

    return ApplicationApplyResponse(
        application_id=app_id,
        job_id=job_id,
        candidate_name=resolved_name,
        stage=stage,  # type: ignore[arg-type]
        match_score=hybrid_match,
        semantic_similarity=similarity_pct,
        rubric_score=eval_data.rubric_score,
        matched_strengths=eval_data.matched_strengths,
        missing_gaps=eval_data.missing_gaps,
        qualified_for_assessment=qualified,
        assessment_url=f"/assessment/{app_id}" if qualified else None,
        ai_latency_ms=total_latency,
    )


@router.patch("/applications/{application_id}/stage")
def update_application_stage(
    application_id: str,
    payload: StageUpdateRequest,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    require_role(employer, "owner", "recruiter")
    supabase = get_supabase_admin()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    app = (
        supabase.table("applications")
        .select("id, job_id")
        .eq("id", application_id)
        .maybe_single()
        .execute()
        .data
    )
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    require_job_owner(supabase, str(app["job_id"]), employer.id)

    supabase.table("applications").update({"stage": payload.stage}).eq("id", application_id).execute()
    return {"application_id": application_id, "stage": payload.stage}


@router.get("/applications/{application_id}/notes", response_model=list[ApplicationNoteResponse])
def list_application_notes(
    application_id: str,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    supabase = get_supabase_admin()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    app = (
        supabase.table("applications")
        .select("id, job_id")
        .eq("id", application_id)
        .maybe_single()
        .execute()
        .data
    )
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    require_job_owner(supabase, str(app["job_id"]), employer.id)

    rows = (
        supabase.table("application_notes")
        .select("id, application_id, author_email, note, created_at")
        .eq("application_id", application_id)
        .order("created_at", desc=True)
        .execute()
        .data
        or []
    )
    return [
        ApplicationNoteResponse(
            id=str(r["id"]),
            application_id=str(r["application_id"]),
            author_email=str(r["author_email"]),
            note=str(r["note"]),
            created_at=str(r["created_at"]),
        )
        for r in rows
    ]


@router.post("/applications/{application_id}/notes", response_model=ApplicationNoteResponse, status_code=status.HTTP_201_CREATED)
def add_application_note(
    application_id: str,
    payload: ApplicationNoteRequest,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    supabase = get_supabase_admin()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    app = (
        supabase.table("applications")
        .select("id, job_id")
        .eq("id", application_id)
        .maybe_single()
        .execute()
        .data
    )
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    require_job_owner(supabase, str(app["job_id"]), employer.id)

    res = (
        supabase.table("application_notes")
        .insert(
            {
                "application_id": application_id,
                "employer_id": employer.id,
                "author_email": employer.actor_email,
                "note": payload.note.strip(),
            }
        )
        .execute()
    )
    row = (res.data or [None])[0]
    if not row:
        raise HTTPException(status_code=500, detail="Could not save team note.")

    return ApplicationNoteResponse(
        id=str(row["id"]),
        application_id=str(row["application_id"]),
        author_email=str(row["author_email"]),
        note=str(row["note"]),
        created_at=str(row["created_at"]),
    )


@router.post("/jobs/{job_id}/semantic-search", response_model=list[SemanticSearchMatch])
def semantic_search_candidates(
    job_id: str,
    payload: SemanticSearchRequest,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    supabase = get_supabase_admin()
    if supabase is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")
    require_job_owner(supabase, job_id, employer.id)

    query_vec, _ = generate_embedding(payload.query.strip(), "RETRIEVAL_QUERY")
    rows = (
        supabase.table("applications")
        .select("id, candidate_name, candidate_email, stage, resume_embedding, match_score, technical_score, final_score")
        .eq("job_id", job_id)
        .execute()
        .data
        or []
    )
    matches: list[SemanticSearchMatch] = []
    for row in rows:
        emb = parse_pgvector(row.get("resume_embedding"))
        sim = round(max(0.0, cosine_similarity(query_vec, emb)) * 100.0, 1) if emb else 0.0
        matches.append(
            SemanticSearchMatch(
                application_id=str(row["id"]),
                candidate_name=str(row["candidate_name"]),
                candidate_email=str(row["candidate_email"]),
                stage=row["stage"],
                query_similarity=sim,
                match_score=float(row.get("match_score") or 0),
                technical_score=float(row.get("technical_score") or 0),
                final_score=float(row.get("final_score") or 0),
            )
        )
    matches.sort(key=lambda m: (m.query_similarity, m.final_score), reverse=True)
    return matches[: payload.limit]
