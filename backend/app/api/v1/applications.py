import uuid

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
    status,
)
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
    ApplicationApplyResponse,
    SignedUrlResponse,
    StageUpdateRequest,
    StageUpdateResponse,
)
from app.schemas.team import ApplicationNoteRequest, ApplicationNoteResponse
from app.services.email_service import notify_candidate_assessment_unlocked
from app.services.gemini_engine import AIEngineProtocol, get_ai_engine
from app.services.observability import emit_langfuse_trace, record_ai_trace
from app.services.pdf_extractor import extract_resume_document
from app.services.vector_ranker import (
    compute_hybrid_match_score,
    cosine_similarity,
    parse_pgvector,
)

router = APIRouter(tags=["applications"])
settings = get_settings()

PASS_GATE_THRESHOLD = 70.0


def _usage_tuple(ai_engine: AIEngineProtocol, default_model: str) -> tuple[str, int, int]:
    usage = getattr(ai_engine, "last_usage", None) or {}
    return (
        str(usage.get("model") or default_model),
        int(usage.get("prompt_tokens") or 0),
        int(usage.get("completion_tokens") or 0),
    )


@router.post(
    "/jobs/{job_id}/apply",
    response_model=ApplicationApplyResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("apply", settings.rate_limit_apply_per_minute))],
)
async def apply_to_job(
    job_id: str,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    candidate_name: str = Form(default=""),
    candidate_email: str = Form(default=""),
    linkedin_github_url: str = Form(default=""),
    supabase: Client = Depends(get_supabase_admin_client),
    ai_engine: AIEngineProtocol = Depends(get_ai_engine),
) -> ApplicationApplyResponse:
    """Ingest PDF/DOCX resume, store privately, score via pgvector + Gemini, and gate >= 70."""
    job_res = supabase.table("jobs").select("*").eq("id", job_id).maybe_single().execute()
    job = job_res.data if job_res else None
    if not job or not job.get("is_active"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found or currently paused.",
        )

    employer_res = (
        supabase.table("employers")
        .select("id, company_name, plan_tier, screenings_used, max_screenings")
        .eq("id", job["employer_id"])
        .maybe_single()
        .execute()
    )
    employer_row = employer_res.data if employer_res else None
    if not employer_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employer workspace not found.")

    screenings_used = int(employer_row.get("screenings_used") or 0)
    max_screenings = int(employer_row.get("max_screenings") or 15)
    if employer_row.get("plan_tier") == "free_pilot" and screenings_used >= max_screenings:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                "This employer's Free Pilot screening quota (15 candidates) has been reached. "
                "The employer must upgrade to Veltrix Pro to accept additional screenings."
            ),
        )

    normalized_form_email = candidate_email.strip().lower()
    if normalized_form_email:
        dup_check = (
            supabase.table("applications")
            .select("id")
            .eq("job_id", job_id)
            .eq("candidate_email", normalized_form_email)
            .maybe_single()
            .execute()
        )
        if dup_check and dup_check.data:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An application with this email has already been submitted for this role.",
            )

    file_bytes = await file.read()
    raw_text, file_ext, canonical_mime = extract_resume_document(
        file.filename, file.content_type, file_bytes
    )

    eval_result, eval_latency_ms = ai_engine.evaluate_resume(
        resume_text=raw_text,
        job_title=str(job["title"]),
        job_description=str(job["description"]),
        required_skills=list(job.get("required_skills") or []),
    )
    eval_model, eval_in, eval_out = _usage_tuple(ai_engine, settings.gemini_flash_model)

    resolved_email = normalized_form_email or eval_result.email.strip().lower()
    if not resolved_email or "@" not in resolved_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter your email address in the application form.",
        )

    if not normalized_form_email:
        dup_check = (
            supabase.table("applications")
            .select("id")
            .eq("job_id", job_id)
            .eq("candidate_email", resolved_email)
            .maybe_single()
            .execute()
        )
        if dup_check and dup_check.data:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An application with this email has already been submitted for this role.",
            )

    resolved_name = candidate_name.strip() or eval_result.full_name.strip() or "Candidate"

    resume_vec, embed_latency_ms = ai_engine.generate_embedding(
        raw_text, task_type="RETRIEVAL_DOCUMENT"
    )
    embed_model, embed_in, embed_out = _usage_tuple(ai_engine, settings.gemini_embedding_model)

    job_vec = parse_pgvector(job.get("job_embedding"))
    cos_sim = cosine_similarity(job_vec, resume_vec) if job_vec else 0.0
    similarity_pct, hybrid_match_score = compute_hybrid_match_score(
        rubric_score=eval_result.rubric_score,
        semantic_similarity=cos_sim,
    )

    storage_path = f"{job_id}/{uuid.uuid4()}.{file_ext}"
    supabase.storage.from_(settings.supabase_storage_bucket).upload(
        path=storage_path,
        file=file_bytes,
        file_options={"content-type": canonical_mime, "upsert": "false"},
    )

    qualified = hybrid_match_score >= PASS_GATE_THRESHOLD
    stage = "Testing" if qualified else "Applied"
    total_latency_ms = eval_latency_ms + embed_latency_ms

    generated_questions = []
    q_latency_ms = 0
    q_model = settings.gemini_flash_model
    q_in, q_out = 0, 0
    if qualified:
        generated_ai, q_latency_ms = ai_engine.generate_assessment_questions(
            job_title=str(job["title"]),
            required_skills=list(job.get("required_skills") or []),
            strongest_project=eval_result.strongest_project,
            resume_text=raw_text,
        )
        q_model, q_in, q_out = _usage_tuple(ai_engine, settings.gemini_flash_model)
        generated_questions = [q.model_dump() for q in generated_ai.questions]
        total_latency_ms += q_latency_ms

    application_payload = {
        "job_id": job_id,
        "candidate_name": resolved_name,
        "candidate_email": resolved_email,
        "linkedin_github_url": linkedin_github_url.strip() or None,
        "resume_storage_path": storage_path,
        "resume_text": raw_text,
        "years_of_experience": eval_result.years_of_experience,
        "strongest_project": eval_result.strongest_project,
        "education": eval_result.education,
        "extracted_skills": eval_result.core_skills,
        "extracted_profile": {
            "strongest_project": eval_result.strongest_project,
            "education": eval_result.education,
            "years_of_experience": eval_result.years_of_experience,
        },
        "resume_embedding": resume_vec,
        "semantic_similarity": similarity_pct,
        "rubric_score": round(eval_result.rubric_score, 1),
        "match_score": hybrid_match_score,
        "matched_strengths": eval_result.matched_strengths,
        "missing_gaps": eval_result.missing_gaps,
        "ai_reasoning_summary": eval_result.reasoning_summary,
        "ai_latency_ms": total_latency_ms,
        "technical_score": 0.0,
        "final_score": round(0.40 * hybrid_match_score, 1),
        "stage": stage,
    }

    try:
        inserted_res = supabase.table("applications").insert(application_payload).execute()
    except Exception as exc:
        if "duplicate" in str(exc).lower() or "unique" in str(exc).lower():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An application with this email has already been submitted for this role.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not save candidate application.",
        ) from exc

    app_row = inserted_res.data[0]
    app_id = str(app_row["id"])
    emp_id = str(job["employer_id"])

    record_ai_trace(
        supabase,
        employer_id=emp_id,
        job_id=job_id,
        application_id=app_id,
        operation="resume_eval",
        model=eval_model,
        prompt_tokens=eval_in,
        completion_tokens=eval_out,
        latency_ms=eval_latency_ms,
    )
    record_ai_trace(
        supabase,
        employer_id=emp_id,
        job_id=job_id,
        application_id=app_id,
        operation="resume_embedding",
        model=embed_model,
        prompt_tokens=embed_in,
        completion_tokens=embed_out,
        latency_ms=embed_latency_ms,
    )
    background_tasks.add_task(
        emit_langfuse_trace,
        settings,
        f"apply-{app_id}",
        "resume_eval",
        eval_model,
        eval_in,
        eval_out,
        eval_latency_ms,
        {"job_id": job_id, "application_id": app_id},
    )

    if qualified:
        supabase.table("assessments").insert(
            {
                "application_id": app_id,
                "questions": generated_questions,
                "time_limit_seconds": settings.assessment_time_limit_seconds,
                "status": "pending",
            }
        ).execute()
        record_ai_trace(
            supabase,
            employer_id=emp_id,
            job_id=job_id,
            application_id=app_id,
            operation="question_gen",
            model=q_model,
            prompt_tokens=q_in,
            completion_tokens=q_out,
            latency_ms=q_latency_ms,
        )
        background_tasks.add_task(
            notify_candidate_assessment_unlocked,
            settings=settings,
            candidate_email=resolved_email,
            candidate_name=resolved_name,
            job_title=str(job["title"]),
            company_name=str(job["company_name"]),
            application_id=app_id,
        )

    supabase.table("employers").update(
        {"screenings_used": screenings_used + 1}
    ).eq("id", emp_id).execute()

    return ApplicationApplyResponse(
        application_id=app_id,
        job_id=job_id,
        candidate_name=resolved_name,
        stage=stage,
        match_score=hybrid_match_score,
        semantic_similarity=similarity_pct,
        rubric_score=round(eval_result.rubric_score, 1),
        matched_strengths=eval_result.matched_strengths,
        missing_gaps=eval_result.missing_gaps,
        qualified_for_assessment=qualified,
        assessment_url=f"/assessment/{app_id}" if qualified else None,
        ai_latency_ms=total_latency_ms,
    )


@router.get("/applications/{application_id}/resume-url", response_model=SignedUrlResponse)
async def get_resume_signed_url(
    application_id: str,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
    supabase: Client = Depends(get_supabase_admin_client),
) -> SignedUrlResponse:
    """Generate a temporary 60-second private Signed URL for an owned job's resume."""
    app_res = (
        supabase.table("applications")
        .select("id, job_id, resume_storage_path")
        .eq("id", application_id)
        .maybe_single()
        .execute()
    )
    app = app_res.data if app_res else None
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")

    require_job_owner(supabase, str(app["job_id"]), employer.id)

    storage_path = app.get("resume_storage_path")
    if not storage_path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No resume file attached to this application.",
        )

    expires_in = 60
    signed_data = supabase.storage.from_(settings.supabase_storage_bucket).create_signed_url(
        path=str(storage_path),
        expires_in=expires_in,
    )
    signed_url = (
        signed_data.get("signedURL")
        or signed_data.get("signedUrl")
        or signed_data.get("signed_url")
    )
    if not signed_url:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to generate signed resume download URL.",
        )

    return SignedUrlResponse(signed_url=str(signed_url), expires_in_seconds=expires_in)


@router.patch("/applications/{application_id}/stage", response_model=StageUpdateResponse)
async def update_application_stage(
    application_id: str,
    payload: StageUpdateRequest,
    employer: AuthenticatedEmployer = Depends(require_roles("owner", "recruiter")),
    supabase: Client = Depends(get_supabase_admin_client),
) -> StageUpdateResponse:
    """Move candidate across hiring stages (Applied, Testing, Completed, Shortlisted, Rejected)."""
    app_res = (
        supabase.table("applications")
        .select("id, job_id")
        .eq("id", application_id)
        .maybe_single()
        .execute()
    )
    app = app_res.data if app_res else None
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")

    require_job_owner(supabase, str(app["job_id"]), employer.id)

    supabase.table("applications").update({"stage": payload.stage}).eq("id", application_id).execute()
    return StageUpdateResponse(application_id=application_id, stage=payload.stage)


@router.get("/applications/{application_id}/notes", response_model=list[ApplicationNoteResponse])
async def list_application_notes(
    application_id: str,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
    supabase: Client = Depends(get_supabase_admin_client),
) -> list[ApplicationNoteResponse]:
    """List collaborative hiring team notes for an owned application."""
    app_res = (
        supabase.table("applications")
        .select("id, job_id")
        .eq("id", application_id)
        .maybe_single()
        .execute()
    )
    app = app_res.data if app_res else None
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")

    require_job_owner(supabase, str(app["job_id"]), employer.id)

    notes_res = (
        supabase.table("application_notes")
        .select("id, application_id, author_email, note, created_at")
        .eq("application_id", application_id)
        .order("created_at", desc=True)
        .execute()
    )
    return [
        ApplicationNoteResponse(
            id=str(r["id"]),
            application_id=str(r["application_id"]),
            author_email=str(r["author_email"]),
            note=str(r["note"]),
            created_at=r["created_at"],
        )
        for r in (notes_res.data or [])
    ]


@router.post(
    "/applications/{application_id}/notes",
    response_model=ApplicationNoteResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_application_note(
    application_id: str,
    payload: ApplicationNoteRequest,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
    supabase: Client = Depends(get_supabase_admin_client),
) -> ApplicationNoteResponse:
    """Allow any workspace member (owner/recruiter/reviewer) to add a hiring review note."""
    app_res = (
        supabase.table("applications")
        .select("id, job_id")
        .eq("id", application_id)
        .maybe_single()
        .execute()
    )
    app = app_res.data if app_res else None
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
    row = res.data[0]
    return ApplicationNoteResponse(
        id=str(row["id"]),
        application_id=str(row["application_id"]),
        author_email=str(row["author_email"]),
        note=str(row["note"]),
        created_at=row["created_at"],
    )
