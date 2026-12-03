from fastapi import APIRouter, Depends
from supabase import Client

from app.core.auth import AuthenticatedEmployer, get_current_employer
from app.core.clients import get_supabase_admin_client
from app.core.config import get_settings
from app.schemas.analytics import (
    AITraceItem,
    AnalyticsOverviewResponse,
    ScoreBucket,
)

router = APIRouter(tags=["analytics"])
settings = get_settings()


@router.get("/analytics/overview", response_model=AnalyticsOverviewResponse)
async def get_workspace_analytics(
    employer: AuthenticatedEmployer = Depends(get_current_employer),
    supabase: Client = Depends(get_supabase_admin_client),
) -> AnalyticsOverviewResponse:
    """Return real-time hiring funnel analytics, score distributions, and AI trace metrics."""
    jobs_res = (
        supabase.table("jobs")
        .select("id, is_active")
        .eq("employer_id", employer.id)
        .execute()
    )
    job_rows = jobs_res.data or []
    job_ids = [str(j["id"]) for j in job_rows]

    app_rows: list[dict] = []
    if job_ids:
        apps_res = (
            supabase.table("applications")
            .select("id, match_score, technical_score, final_score, stage")
            .in_("job_id", job_ids)
            .execute()
        )
        app_rows = apps_res.data or []

    trace_rows: list[dict] = []
    try:
        traces_res = (
            supabase.table("ai_traces")
            .select(
                "id, operation, model, prompt_tokens, completion_tokens, "
                "total_tokens, estimated_cost_usd, latency_ms, status, created_at"
            )
            .eq("employer_id", employer.id)
            .order("created_at", desc=True)
            .limit(25)
            .execute()
        )
        trace_rows = traces_res.data or []
    except Exception:
        trace_rows = []

    total_apps = len(app_rows)
    passed_gate = sum(1 for a in app_rows if float(a.get("match_score") or 0) >= 70.0)
    completed = sum(
        1 for a in app_rows if str(a.get("stage")) in ("Completed", "Shortlisted")
    )
    shortlisted = sum(1 for a in app_rows if str(a.get("stage")) == "Shortlisted")

    avg_match = (
        round(sum(float(a.get("match_score") or 0) for a in app_rows) / total_apps, 1)
        if total_apps
        else 0.0
    )
    tech_scores = [
        float(a.get("technical_score") or 0)
        for a in app_rows
        if float(a.get("technical_score") or 0) > 0
    ]
    avg_tech = (
        round(sum(tech_scores) / len(tech_scores), 1) if tech_scores else 0.0
    )
    avg_final = (
        round(sum(float(a.get("final_score") or 0) for a in app_rows) / total_apps, 1)
        if total_apps
        else 0.0
    )

    buckets = [
        ScoreBucket(label="0-39", count=0),
        ScoreBucket(label="40-59", count=0),
        ScoreBucket(label="60-79", count=0),
        ScoreBucket(label="80-100", count=0),
    ]
    for a in app_rows:
        score = float(a.get("final_score") or 0)
        if score < 40:
            buckets[0].count += 1
        elif score < 60:
            buckets[1].count += 1
        elif score < 80:
            buckets[2].count += 1
        else:
            buckets[3].count += 1

    total_tokens = sum(int(t.get("total_tokens") or 0) for t in trace_rows)
    total_cost = round(
        sum(float(t.get("estimated_cost_usd") or 0.0) for t in trace_rows), 6
    )
    avg_latency = (
        int(sum(int(t.get("latency_ms") or 0) for t in trace_rows) / len(trace_rows))
        if trace_rows
        else 0
    )

    traces = [
        AITraceItem(
            id=str(t["id"]),
            operation=str(t["operation"]),
            model=str(t["model"]),
            prompt_tokens=int(t.get("prompt_tokens") or 0),
            completion_tokens=int(t.get("completion_tokens") or 0),
            total_tokens=int(t.get("total_tokens") or 0),
            estimated_cost_usd=float(t.get("estimated_cost_usd") or 0.0),
            latency_ms=int(t.get("latency_ms") or 0),
            status=str(t.get("status") or "ok"),
            created_at=t["created_at"],
        )
        for t in trace_rows
    ]

    langfuse_enabled = bool(
        settings.langfuse_public_key.strip() and settings.langfuse_secret_key.strip()
    )
    e2b_enabled = bool(settings.e2b_api_key.strip())

    return AnalyticsOverviewResponse(
        total_jobs=len(job_rows),
        active_jobs=sum(1 for j in job_rows if j.get("is_active")),
        total_applicants=total_apps,
        passed_cv_gate=passed_gate,
        completed_assessments=completed,
        shortlisted_count=shortlisted,
        avg_match_score=avg_match,
        avg_technical_score=avg_tech,
        avg_final_score=avg_final,
        avg_ai_latency_ms=avg_latency,
        total_ai_tokens=total_tokens,
        total_estimated_cost_usd=total_cost,
        score_distribution=buckets,
        recent_traces=traces,
        langfuse_enabled=langfuse_enabled,
        e2b_enabled=e2b_enabled,
        observability_note=(
            "Langfuse cloud sync active"
            if langfuse_enabled
            else "Local PostgreSQL ai_traces logging active (set LANGFUSE_PUBLIC_KEY & LANGFUSE_SECRET_KEY to stream to Langfuse)"
        ),
    )
