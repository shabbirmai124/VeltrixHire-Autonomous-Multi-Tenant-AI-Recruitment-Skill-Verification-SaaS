from __future__ import annotations

import re
import uuid
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.rate_limit import check_sliding_window_rate_limit, extract_client_ip
from app.core.security import (
    ApiHttpError,
    AuthenticatedEmployer,
    LOCAL_SESSION_COOKIE,
    SESSION_TTL_SECONDS,
    escape_csv_cell,
    extract_local_session_token,
    hash_local_password,
    mark_employer_deleted,
    require_role,
    revoke_local_session_token,
    sanitize_external_url,
    sign_local_session_token,
    verify_local_password,
    verify_local_session_token,
)
from app.models.schemas import (
    BillingUpgradeRequest,
    BulkStageUpdateRequest,
    LocalAuthRequest,
    NoteCreateRequest,
    StageUpdateRequest,
    TeamInviteRequest,
    TeamRoleUpdateRequest,
    WorkspaceSettingsUpdateRequest,
)
from app.routers.jobs import _require_job_owner
from app.services.auth_dep import (
    PASS_GATE_THRESHOLD,
    VALID_STAGES,
    get_current_employer,
    require_csrf_safe_mutation,
    to_leaderboard_candidate,
    utc_now_iso,
)
from app.services.demo_data import DEMO_ACCOUNT_EMAIL
from app.services.store import get_memory_store, get_supabase_admin_client, record_audit_event

router = APIRouter(tags=["workspace"])


def _assert_valid_stage(raw: str) -> str:
    if raw not in VALID_STAGES:
        raise ApiHttpError(
            400,
            "Invalid stage. Must be Applied, Testing, Completed, Shortlisted, or Rejected.",
        )
    return raw


VALID_PAYMENT_METHODS = {"bkash", "nagad", "bank_transfer", "stripe"}


def _is_https_request(request: Request) -> bool:
    proto = (request.headers.get("x-forwarded-proto") or "").lower()
    origin = (request.headers.get("origin") or "").lower()
    host = (
        request.headers.get("x-forwarded-host") or request.headers.get("host") or ""
    ).lower()
    return (
        request.url.scheme == "https"
        or "https" in proto
        or origin.startswith("https://")
        or host.endswith(".run.app")
    )


def _attach_session_cookie(request: Request, response: Response, token: str) -> None:
    is_https = _is_https_request(request)
    response.set_cookie(
        key=LOCAL_SESSION_COOKIE,
        value=token,
        httponly=True,
        max_age=SESSION_TTL_SECONDS,
        secure=is_https,
        samesite="none" if is_https else "lax",
        path="/",
    )


@router.get("/api/auth/local")
async def get_local_session(request: Request) -> dict[str, object]:
    raw = extract_local_session_token(
        request.headers.get("authorization"),
        request.headers.get("cookie"),
    )
    payload = verify_local_session_token(raw) if raw else None
    if not payload:
        return {"authenticated": False, "mode": "local", "employer": None, "user": None}
    employer_obj = {
        "id": payload["employer_id"],
        "email": payload["email"],
        "company_name": payload["company_name"],
        "role": payload.get("role", "owner"),
    }
    return {
        "authenticated": True,
        "mode": "local",
        "employer": employer_obj,
        "user": employer_obj,
    }


@router.post("/api/auth/local")
async def post_local_auth(
    request: Request, body: LocalAuthRequest, response: Response
) -> Any:
    store = get_memory_store()
    if body.action == "password_reset":
        ip = extract_client_ip(dict(request.headers))
        rl = check_sliding_window_rate_limit(f"pwreset:{ip}", 3, 3600.0)
        if not rl.allowed:
            return JSONResponse(
                {
                    "detail": f"Too many password reset attempts. Retry in {rl.retry_after_seconds}s."
                },
                status_code=429,
                headers={"Retry-After": str(rl.retry_after_seconds)},
            )
        return {"ok": True}

    if body.action == "logout":
        active_token = extract_local_session_token(
            request.headers.get("authorization"),
            request.headers.get("cookie"),
        )
        revoke_local_session_token(active_token)
        is_https = _is_https_request(request)
        response.delete_cookie(
            LOCAL_SESSION_COOKIE,
            path="/",
            secure=is_https,
            samesite="none" if is_https else "lax",
        )
        return {"ok": True, "authenticated": False}

    if body.action in {"login", "signup", "demo"}:
        ip = extract_client_ip(dict(request.headers))
        rl = check_sliding_window_rate_limit(f"auth:{ip}", 5, 60.0)
        if not rl.allowed:
            return JSONResponse(
                {
                    "detail": f"Too many authentication attempts. Retry in {rl.retry_after_seconds}s."
                },
                status_code=429,
                headers={"Retry-After": str(rl.retry_after_seconds)},
            )

    if body.action == "demo":
        acc = store.accounts.get(DEMO_ACCOUNT_EMAIL)
        if not acc:
            raise ApiHttpError(500, "Demo account unavailable.")
        token = sign_local_session_token(
            {
                "employer_id": acc["employer_id"],
                "actor_user_id": acc["employer_id"],
                "email": acc["email"],
                "company_name": acc["company_name"],
                "role": "owner",
            }
        )
        _attach_session_cookie(request, response, token)
        employer_obj = {
            "id": acc["employer_id"],
            "email": acc["email"],
            "company_name": acc["company_name"],
            "role": "owner",
        }
        return {
            "ok": True,
            "authenticated": True,
            "token": token,
            "employer": employer_obj,
            "user": employer_obj,
        }

    email = (body.email or "").strip().lower()
    password = body.password or ""
    if not email or "@" not in email:
        raise ApiHttpError(400, "Enter a valid email address.")
    if len(password) < 6:
        raise ApiHttpError(
            400, "Enter a valid work email and a password of at least 6 characters."
        )

    if body.action == "signup":
        if email in store.accounts:
            raise ApiHttpError(
                409,
                "An employer account with this email already exists. Please sign in instead.",
            )
        company = (
            (body.company_name or body.companyName or "").strip()
            or email.split("@")[0]
        )
        emp_id = str(uuid.uuid4())
        salt, pwd_hash = hash_local_password(password)
        store.employers[emp_id] = {
            "id": emp_id,
            "company_name": company,
            "email": email,
            "plan_tier": "free_pilot",
            "max_screenings": 15,
            "screenings_used": 0,
            "calendly_url": None,
        }
        store.accounts[email] = {
            "email": email,
            "employer_id": emp_id,
            "company_name": company,
            "password_salt": salt,
            "password_hash": pwd_hash,
            "created_at": utc_now_iso(),
        }
    else:
        acc = store.accounts.get(email)
        if not acc or not verify_local_password(
            password, acc["password_salt"], acc["password_hash"]
        ):
            raise ApiHttpError(401, "Invalid work email or password.")
        emp_id = acc["employer_id"]
        company = acc["company_name"]

    token = sign_local_session_token(
        {
            "employer_id": emp_id,
            "actor_user_id": emp_id,
            "email": email,
            "company_name": company,
            "role": "owner",
        }
    )
    _attach_session_cookie(request, response, token)
    employer_obj = {
        "id": emp_id,
        "email": email,
        "company_name": company,
        "role": "owner",
    }
    return {
        "ok": True,
        "authenticated": True,
        "token": token,
        "employer": employer_obj,
        "user": employer_obj,
    }


@router.get("/api/v1/candidates")
async def list_candidates(
    q: str | None = None,
    job_id: str | None = None,
    stage: str | None = None,
    min_score: float | None = None,
    integrity: str | None = None,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    store = get_memory_store()
    jobs_map = {
        j["id"]: j for j in store.jobs.values() if j["employer_id"] == employer.id
    }
    pool = []
    for a in store.applications.values():
        if a["job_id"] not in jobs_map:
            continue
        job = jobs_map[a["job_id"]]
        assess = store.assessments.get(a["id"])
        cand = to_leaderboard_candidate(a, assess)
        cand["job_id"] = job["id"]
        cand["job_title"] = job["title"]
        cand["department"] = job["department"]
        pool.append(cand)

    q_lower = (q or "").strip().lower()
    filtered = []
    for c in pool:
        if job_id and job_id != "all" and c["job_id"] != job_id:
            continue
        if stage and stage != "All" and c["stage"] != stage:
            continue
        if min_score is not None and c["final_score"] < min_score:
            continue
        flagged = (
            c["tab_switches"] > 0
            or c["paste_burst_count"] > 0
            or c["overtime_flagged"]
        )
        if integrity == "clean" and flagged:
            continue
        if integrity == "flagged" and not flagged:
            continue
        if q_lower:
            hay = " ".join(
                [
                    c["candidate_name"],
                    c["candidate_email"],
                    c["job_title"],
                    " ".join(c["extracted_skills"]),
                    c.get("strongest_project") or "",
                ]
            ).lower()
            if q_lower not in hay:
                continue
        filtered.append(c)

    filtered.sort(key=lambda c: c["final_score"], reverse=True)
    return filtered


@router.patch("/api/v1/applications/{application_id}/stage")
async def update_application_stage(
    application_id: str,
    body: StageUpdateRequest,
    employer: AuthenticatedEmployer = Depends(require_csrf_safe_mutation),
):
    require_role(employer, "owner", "recruiter")
    valid_stage = _assert_valid_stage(body.stage)
    store = get_memory_store()
    app = store.applications.get(application_id)
    if not app:
        raise ApiHttpError(404, "Application not found.")
    _require_job_owner(app["job_id"], employer.id)
    prev = app["stage"]
    app["stage"] = valid_stage
    record_audit_event(
        store,
        employer.id,
        employer.actor_email,
        employer.role,
        "candidate.stage_changed",
        "application",
        f"Moved {app['candidate_name']} from {prev} to {valid_stage}.",
        application_id,
    )
    return {"application_id": application_id, "stage": valid_stage}


@router.post("/api/v1/applications/bulk-stage")
async def bulk_update_stage(
    body: BulkStageUpdateRequest,
    employer: AuthenticatedEmployer = Depends(require_csrf_safe_mutation),
):
    require_role(employer, "owner", "recruiter")
    valid_stage = _assert_valid_stage(body.stage)
    ids = list(dict.fromkeys(i.strip() for i in body.application_ids if i.strip()))
    if not ids:
        raise ApiHttpError(400, "Select at least one candidate to update.")
    if len(ids) > 100:
        raise ApiHttpError(400, "Bulk stage updates are limited to 100 candidates at a time.")

    store = get_memory_store()
    for app_id in ids:
        app = store.applications.get(app_id)
        if not app:
            raise ApiHttpError(404, f"Application {app_id} not found.")
        _require_job_owner(app["job_id"], employer.id)
    for app_id in ids:
        store.applications[app_id]["stage"] = valid_stage

    record_audit_event(
        store,
        employer.id,
        employer.actor_email,
        employer.role,
        "candidate.bulk_stage_changed",
        "application",
        f"Bulk moved {len(ids)} candidate(s) to {valid_stage}.",
        ids[0],
    )
    return {"updated_count": len(ids), "stage": valid_stage}


@router.get("/api/v1/applications/{application_id}/notes")
async def list_application_notes(
    application_id: str,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    store = get_memory_store()
    app = store.applications.get(application_id)
    if not app:
        raise ApiHttpError(404, "Application not found.")
    _require_job_owner(app["job_id"], employer.id)
    return store.notes.get(application_id, [])


@router.post("/api/v1/applications/{application_id}/notes", status_code=201)
async def add_application_note(
    application_id: str,
    body: NoteCreateRequest,
    employer: AuthenticatedEmployer = Depends(require_csrf_safe_mutation),
):
    cleaned = body.note.strip()
    if len(cleaned) < 2:
        raise ApiHttpError(400, "Note must be at least 2 characters.")
    store = get_memory_store()
    app = store.applications.get(application_id)
    if not app:
        raise ApiHttpError(404, "Application not found.")
    _require_job_owner(app["job_id"], employer.id)

    created = {
        "id": str(uuid.uuid4()),
        "application_id": application_id,
        "author_email": employer.actor_email,
        "note": cleaned,
        "created_at": utc_now_iso(),
    }
    store.notes[application_id] = [created, *store.notes.get(application_id, [])]
    record_audit_event(
        store,
        employer.id,
        employer.actor_email,
        employer.role,
        "candidate.note_added",
        "application",
        f"Added evaluation note for {app['candidate_name']}.",
        application_id,
    )
    return created


@router.get("/api/v1/applications/{application_id}/resume-url")
async def get_resume_signed_url(
    application_id: str,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    store = get_memory_store()
    app = store.applications.get(application_id)
    if not app:
        raise ApiHttpError(404, "Application not found.")
    _require_job_owner(app["job_id"], employer.id)
    raise ApiHttpError(404, "No binary resume file stored in local preview mode.")


@router.get("/api/v1/analytics/overview")
async def analytics_overview(
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    store = get_memory_store()
    settings = get_settings()
    jobs_list = [j for j in store.jobs.values() if j["employer_id"] == employer.id]
    job_ids = {j["id"] for j in jobs_list}
    apps = [a for a in store.applications.values() if a["job_id"] in job_ids]

    threshold_map = {
        j["id"]: float(j.get("pass_threshold", PASS_GATE_THRESHOLD)) for j in jobs_list
    }
    passed_gate = sum(
        1 for a in apps if a["match_score"] >= threshold_map.get(a["job_id"], PASS_GATE_THRESHOLD)
    )
    completed = sum(1 for a in apps if a["stage"] in {"Completed", "Shortlisted"})
    shortlisted = sum(1 for a in apps if a["stage"] == "Shortlisted")

    clean_sessions = 0
    flagged_sessions = 0
    for a in apps:
        assess = store.assessments.get(a["id"])
        if assess and assess.get("status") == "graded":
            is_flagged = bool(
                assess.get("tab_switches", 0) > 0
                or assess.get("paste_burst_count", 0) > 0
                or assess.get("overtime_flagged", False)
            )
            if is_flagged:
                flagged_sessions += 1
            else:
                clean_sessions += 1

    job_breakdown = []
    for j in jobs_list:
        j_apps = [a for a in apps if a["job_id"] == j["id"]]
        gate = float(j.get("pass_threshold", PASS_GATE_THRESHOLD))
        avg_job = round(
            sum(a["final_score"] for a in j_apps) / len(j_apps), 1
        ) if j_apps else 0.0
        job_breakdown.append(
            {
                "job_id": j["id"],
                "title": j["title"],
                "department": j["department"],
                "is_active": bool(j["is_active"]),
                "total_applicants": len(j_apps),
                "passed_cv_gate": sum(1 for a in j_apps if a["match_score"] >= gate),
                "completed_assessments": sum(
                    1 for a in j_apps if a["stage"] in {"Completed", "Shortlisted"}
                ),
                "shortlisted_count": sum(1 for a in j_apps if a["stage"] == "Shortlisted"),
                "avg_final_score": avg_job,
            }
        )

    buckets = [
        {"label": "0-39", "count": 0},
        {"label": "40-59", "count": 0},
        {"label": "60-79", "count": 0},
        {"label": "80-100", "count": 0},
    ]
    for a in apps:
        sc = float(a["final_score"])
        if sc < 40:
            buckets[0]["count"] += 1
        elif sc < 60:
            buckets[1]["count"] += 1
        elif sc < 80:
            buckets[2]["count"] += 1
        else:
            buckets[3]["count"] += 1

    traces = [t for t in store.traces if t["employer_id"] == employer.id][:25]
    tech_scores = [a["technical_score"] for a in apps if a["technical_score"] > 0]

    return {
        "total_jobs": len(jobs_list),
        "active_jobs": sum(1 for j in jobs_list if j["is_active"]),
        "total_applicants": len(apps),
        "passed_cv_gate": passed_gate,
        "completed_assessments": completed,
        "shortlisted_count": shortlisted,
        "avg_match_score": round(sum(a["match_score"] for a in apps) / len(apps), 1)
        if apps
        else 0.0,
        "avg_technical_score": round(sum(tech_scores) / len(tech_scores), 1)
        if tech_scores
        else 0.0,
        "avg_final_score": round(sum(a["final_score"] for a in apps) / len(apps), 1)
        if apps
        else 0.0,
        "avg_ai_latency_ms": int(sum(t["latency_ms"] for t in traces) / len(traces))
        if traces
        else 0,
        "total_ai_tokens": sum(t["total_tokens"] for t in traces),
        "total_estimated_cost_usd": round(
            sum(t["estimated_cost_usd"] for t in traces), 6
        ),
        "clean_sessions_count": clean_sessions,
        "flagged_sessions_count": flagged_sessions,
        "job_breakdown": job_breakdown,
        "score_distribution": buckets,
        "recent_traces": [
            {k: v for k, v in t.items() if k != "employer_id"} for t in traces
        ],
        "langfuse_enabled": False,
        "e2b_enabled": bool(settings.e2b_api_key),
        "observability_note": "Python FastAPI telemetry & evaluation trace logging active",
    }


@router.get("/api/v1/audit-logs")
async def list_audit_logs(
    action: str | None = None,
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    store = get_memory_store()
    items = [e for e in store.audit_logs if e["employer_id"] == employer.id][:150]
    filt = (action or "").strip().lower()
    if not filt or filt == "all":
        return items
    return [
        i
        for i in items
        if filt in i["action"].lower() or i["entity_type"].lower() == filt
    ]


@router.get("/api/v1/audit-logs/export.csv")
async def export_audit_csv(
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    items = await list_audit_logs(None, employer)
    header = ",".join(
        escape_csv_cell(c)
        for c in [
            "Timestamp",
            "Actor Email",
            "Role",
            "Action",
            "Entity Type",
            "Entity ID",
            "Summary",
        ]
    )
    lines = [header]
    for item in items:
        lines.append(
            ",".join(
                escape_csv_cell(v)
                for v in [
                    item["created_at"],
                    item["actor_email"],
                    item["actor_role"],
                    item["action"],
                    item["entity_type"],
                    item.get("entity_id") or "",
                    item["summary"],
                ]
            )
        )
    return Response(
        content="\n".join(lines),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="veltrixhire-audit-log.csv"'
        },
    )


def _checkout_url(raw: str, employer_id: str) -> str | None:
    try:
        url = urlsplit(raw.strip())
        if url.scheme != "https" or url.netloc.lower() != "buy.stripe.com" or not url.path.strip("/"):
            return None
        query = dict(parse_qsl(url.query))
        query["client_reference_id"] = employer_id
        return urlunsplit(url._replace(query=urlencode(query)))
    except ValueError:
        return None


def _billing_client():
    client = get_supabase_admin_client()
    if get_settings().supabase_configured and client is None:
        raise ApiHttpError(503, "Billing storage unavailable.")
    return client


@router.get("/api/v1/billing/status")
async def billing_status(
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    client = _billing_client()
    store = get_memory_store()
    is_pro = employer.plan_tier == "pro_monthly"
    can_manage = employer.role == "owner"
    pending_id = None
    if client is not None:
        jobs = (
            client.table("jobs").select("id", count="exact", head=True)
            .eq("employer_id", employer.id).eq("is_active", True).execute()
        )
        active_jobs = jobs.count
        if active_jobs is None:
            raise ApiHttpError(503, "Could not load workspace usage.")
        if can_manage and not is_pro:
            rows = (
                client.table("billing_requests").select("id")
                .eq("employer_id", employer.id).eq("status", "pending").limit(1).execute()
            ).data
            pending_id = rows[0]["id"] if rows else None
    else:
        active_jobs = sum(
            1 for j in store.jobs.values() if j["employer_id"] == employer.id and j["is_active"]
        )
        if can_manage and not is_pro:
            pending_id = next((
                row["id"] for row in store.billing_requests
                if row["employer_id"] == employer.id and row["status"] == "pending"
            ), None)
    return {
        "can_manage": can_manage,
        "storage": "supabase" if client is not None else "local",
        "pending_request_id": pending_id,
        "company_name": employer.company_name,
        "plan_tier": employer.plan_tier,
        "active_jobs_count": active_jobs,
        "max_active_jobs": None if is_pro else 1,
        "screenings_used": employer.screenings_used,
        "max_screenings": None if is_pro else employer.max_screenings,
        "stripe_payment_link": (
            _checkout_url(get_settings().stripe_payment_link, employer.id)
            if client is not None and can_manage and not is_pro and not pending_id else None
        ),
        "global_price_usd": 49,
        "local_price_bdt": 4999,
    }


@router.post("/api/v1/billing/upgrade-request", status_code=201)
async def billing_upgrade_request(
    body: BillingUpgradeRequest,
    employer: AuthenticatedEmployer = Depends(require_csrf_safe_mutation),
):
    require_role(employer, "owner")
    if employer.plan_tier == "pro_monthly":
        raise ApiHttpError(409, "This workspace already has Pro.")
    method = body.payment_method.strip().lower()
    if method not in VALID_PAYMENT_METHODS:
        raise ApiHttpError(
            400,
            "Invalid payment method. Choose bkash, nagad, bank_transfer, or stripe.",
        )
    phone = body.contact_phone.strip()
    if not re.fullmatch(r"\+?[0-9() .-]{6,31}", phone) or len(re.sub(r"\D", "", phone)) < 6:
        raise ApiHttpError(400, "Provide a valid contact phone number.")
    reference = (body.transaction_reference or "").strip()
    notes = (body.notes or "").strip()
    if len(reference) > 80 or len(notes) > 500:
        raise ApiHttpError(400, "Use up to 80 characters for the reference and 500 for notes.")
    client = _billing_client()
    store = get_memory_store()
    req_item = {
        "id": str(uuid.uuid4()),
        "payment_method": method,
        "status": "pending",
        "created_at": utc_now_iso(),
    }
    record = {
        **req_item,
        "employer_id": employer.id,
        "contact_phone": phone,
        "transaction_reference": reference or None,
        "notes": notes or None,
    }
    duplicate = "An upgrade request is already pending. Refresh billing for its reference."
    if client is not None:
        try:
            client.table("billing_requests").insert(record).execute()
        except Exception as exc:
            if getattr(exc, "code", None) == "23505":
                raise ApiHttpError(409, duplicate) from exc
            raise ApiHttpError(503, "Could not submit upgrade request.") from exc
        req_item["message"] = "Request received. Pro access starts after payment verification."
    else:
        if any(row["employer_id"] == employer.id and row["status"] == "pending"
               for row in store.billing_requests):
            raise ApiHttpError(409, duplicate)
        store.billing_requests.insert(0, record)
        req_item["message"] = "Local preview only. No payment or activation request was sent."
    record_audit_event(
        store,
        employer.id,
        employer.actor_email,
        employer.role,
        "billing.upgrade_requested",
        "billing",
        f"Submitted Pro upgrade request via {req_item['payment_method']}.",
        req_item["id"],
    )
    return req_item


@router.get("/api/v1/team/settings")
async def get_team_settings(
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    return {
        "id": employer.id,
        "company_name": employer.company_name,
        "email": employer.email,
        "role": employer.role,
        "plan_tier": employer.plan_tier,
        "calendly_url": employer.calendly_url,
    }


@router.patch("/api/v1/team/settings")
async def update_team_settings(
    body: WorkspaceSettingsUpdateRequest,
    employer: AuthenticatedEmployer = Depends(require_csrf_safe_mutation),
):
    require_role(employer, "owner")
    store = get_memory_store()
    emp = store.employers.get(employer.id)
    if not emp:
        raise ApiHttpError(404, "Employer workspace not found.")

    if body.calendly_url is not None:
        if body.calendly_url.strip():
            safe = sanitize_external_url(body.calendly_url)
            if not safe:
                raise ApiHttpError(
                    400, "Default scheduling link must start with http:// or https://."
                )
            emp["calendly_url"] = safe
        else:
            emp["calendly_url"] = None

    if body.company_name is not None and body.company_name.strip():
        emp["company_name"] = body.company_name.strip()

    record_audit_event(
        store,
        employer.id,
        employer.actor_email,
        employer.role,
        "workspace.settings_updated",
        "workspace",
        f"Updated workspace profile for {emp['company_name']}.",
        employer.id,
    )
    return {
        "id": emp["id"],
        "company_name": emp["company_name"],
        "email": emp["email"],
        "role": employer.role,
        "plan_tier": emp["plan_tier"],
        "calendly_url": emp.get("calendly_url"),
    }


@router.get("/api/v1/team/members")
async def list_team_members(
    employer: AuthenticatedEmployer = Depends(get_current_employer),
):
    return get_memory_store().team_members.get(employer.id, [])


@router.post("/api/v1/team/invite", status_code=201)
async def invite_team_member(
    body: TeamInviteRequest,
    employer: AuthenticatedEmployer = Depends(require_csrf_safe_mutation),
):
    require_role(employer, "owner")
    email = body.email.strip().lower()
    if "@" not in email:
        raise ApiHttpError(400, "Provide a valid teammate email address.")
    if email == employer.email.lower():
        raise ApiHttpError(400, "You are already the owner of this workspace.")

    store = get_memory_store()
    members = store.team_members.setdefault(employer.id, [])
    if any(m["email"].lower() == email for m in members):
        raise ApiHttpError(409, "This teammate is already invited to your workspace.")

    created = {
        "id": str(uuid.uuid4()),
        "employer_id": employer.id,
        "email": email,
        "role": body.role,
        "status": "invited",
        "created_at": utc_now_iso(),
    }
    members.append(created)
    record_audit_event(
        store,
        employer.id,
        employer.actor_email,
        employer.role,
        "team.member_invited",
        "team_member",
        f"Invited {email} as {body.role}.",
        created["id"],
    )
    return created


@router.patch("/api/v1/team/members/{member_id}")
async def update_team_member_role(
    member_id: str,
    body: TeamRoleUpdateRequest,
    employer: AuthenticatedEmployer = Depends(require_csrf_safe_mutation),
):
    require_role(employer, "owner")
    if body.role not in {"recruiter", "reviewer"}:
        raise ApiHttpError(400, "Role must be recruiter or reviewer.")
    store = get_memory_store()
    members = store.team_members.get(employer.id, [])
    target = next((m for m in members if m["id"] == member_id), None)
    if not target:
        raise ApiHttpError(404, "Workspace member not found.")
    target["role"] = body.role
    record_audit_event(
        store,
        employer.id,
        employer.actor_email,
        employer.role,
        "team.role_updated",
        "team_member",
        f"Updated {target['email']} role to {body.role}.",
        member_id,
    )
    return target


@router.delete("/api/v1/team/members/{member_id}", status_code=204)
async def remove_team_member(
    member_id: str,
    employer: AuthenticatedEmployer = Depends(require_csrf_safe_mutation),
):
    require_role(employer, "owner")
    store = get_memory_store()
    members = store.team_members.get(employer.id, [])
    target = next((m for m in members if m["id"] == member_id), None)
    if not target:
        raise ApiHttpError(404, "Workspace member not found.")
    store.team_members[employer.id] = [m for m in members if m["id"] != member_id]
    record_audit_event(
        store,
        employer.id,
        employer.actor_email,
        employer.role,
        "team.member_removed",
        "team_member",
        f"Removed {target['email']} from workspace access.",
        member_id,
    )
    return Response(status_code=204)


@router.delete("/api/v1/account")
async def delete_account(
    request: Request,
    response: Response,
    employer: AuthenticatedEmployer = Depends(require_csrf_safe_mutation),
) -> dict[str, object]:
    require_role(employer, "owner")
    store = get_memory_store()
    owned_job_ids = {
        j["id"] for j in store.jobs.values() if j["employer_id"] == employer.id
    }
    for jid in owned_job_ids:
        store.jobs.pop(jid, None)
    for app_id, app_row in list(store.applications.items()):
        if app_row["job_id"] in owned_job_ids:
            store.applications.pop(app_id, None)
            store.assessments.pop(app_id, None)
            store.notes.pop(app_id, None)
    store.billing_requests = [
        row for row in store.billing_requests if row["employer_id"] != employer.id
    ]
    store.team_members.pop(employer.id, None)
    store.audit_logs = [
        entry for entry in store.audit_logs if entry["employer_id"] != employer.id
    ]
    for email_key, acc in list(store.accounts.items()):
        if acc["employer_id"] == employer.id:
            store.accounts.pop(email_key, None)
    store.employers.pop(employer.id, None)
    mark_employer_deleted(employer.id)

    active_token = extract_local_session_token(
        request.headers.get("authorization"),
        request.headers.get("cookie"),
    )
    revoke_local_session_token(active_token)
    is_https = _is_https_request(request)
    response.delete_cookie(
        LOCAL_SESSION_COOKIE,
        path="/",
        secure=is_https,
        samesite="none" if is_https else "lax",
    )
    return {"ok": True, "deleted_employer_id": employer.id}
