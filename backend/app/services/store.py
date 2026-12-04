from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from threading import Lock
from typing import Any
import uuid

from app.core.config import get_settings
from app.services.demo_data import DEMO_EMPLOYER_ID, build_demo_seed_payload

try:
    from supabase import create_client  # type: ignore[import-not-found]
except ImportError:  # pragma: no cover
    create_client = None  # type: ignore[assignment]


@dataclass
class MemoryStore:
    employers: dict[str, dict[str, Any]] = field(default_factory=dict)
    accounts: dict[str, dict[str, Any]] = field(default_factory=dict)
    jobs: dict[str, dict[str, Any]] = field(default_factory=dict)
    applications: dict[str, dict[str, Any]] = field(default_factory=dict)
    assessments: dict[str, dict[str, Any]] = field(default_factory=dict)
    team_members: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    notes: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    billing_requests: list[dict[str, Any]] = field(default_factory=list)
    traces: list[dict[str, Any]] = field(default_factory=list)
    audit_logs: list[dict[str, Any]] = field(default_factory=list)


_LOCK = Lock()
_STORE: MemoryStore | None = None


def _seed_store() -> MemoryStore:
    seed = build_demo_seed_payload()
    store = MemoryStore()
    store.employers[DEMO_EMPLOYER_ID] = seed["employer"]
    store.accounts[seed["account"]["email"]] = seed["account"]
    for j in seed["jobs"]:
        store.jobs[j["id"]] = j
    store.applications.update(seed["applications"])
    store.assessments.update(seed["assessments"])
    store.team_members[DEMO_EMPLOYER_ID] = [
        {
            "id": "mem-1",
            "employer_id": DEMO_EMPLOYER_ID,
            "email": "cto@acmecloud.dev",
            "role": "recruiter",
            "status": "active",
            "created_at": "2026-11-10T09:00:00Z",
        },
        {
            "id": "mem-2",
            "employer_id": DEMO_EMPLOYER_ID,
            "email": "staff-panel@acmecloud.dev",
            "role": "reviewer",
            "status": "active",
            "created_at": "2026-11-12T10:30:00Z",
        },
    ]
    store.audit_logs.append(
        {
            "id": str(uuid.uuid4()),
            "employer_id": DEMO_EMPLOYER_ID,
            "actor_email": seed["employer"]["email"],
            "actor_role": "owner",
            "action": "workspace.seeded",
            "entity_type": "workspace",
            "entity_id": DEMO_EMPLOYER_ID,
            "summary": "Initialized Acme Cloud Systems Python FastAPI workspace.",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
    )
    return store


def get_memory_store() -> MemoryStore:
    global _STORE
    with _LOCK:
        if _STORE is None:
            _STORE = _seed_store()
        return _STORE


def reset_memory_store() -> MemoryStore:
    global _STORE
    with _LOCK:
        _STORE = _seed_store()
        return _STORE


def get_supabase_admin_client() -> Any | None:
    settings = get_settings()
    if not settings.supabase_configured or create_client is None:
        return None
    try:
        return create_client(settings.supabase_url, settings.supabase_service_role_key)
    except Exception:
        return None


def record_memory_trace(
    store: MemoryStore,
    employer_id: str,
    operation: str,
    model: str,
    prompt_tokens: int,
    completion_tokens: int,
    latency_ms: int,
) -> None:
    total = prompt_tokens + completion_tokens
    cost = round((prompt_tokens * 0.075 + completion_tokens * 0.3) / 1_000_000, 6)
    store.traces.insert(
        0,
        {
            "id": str(uuid.uuid4()),
            "employer_id": employer_id,
            "operation": operation,
            "model": model,
            "prompt_tokens": prompt_tokens,
            "completion_tokens": completion_tokens,
            "total_tokens": total,
            "estimated_cost_usd": cost,
            "latency_ms": latency_ms,
            "status": "ok",
            "created_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    del store.traces[200:]


def record_audit_event(
    store: MemoryStore,
    employer_id: str,
    actor_email: str,
    actor_role: str,
    action: str,
    entity_type: str,
    summary: str,
    entity_id: str | None = None,
) -> None:
    store.audit_logs.insert(
        0,
        {
            "id": str(uuid.uuid4()),
            "employer_id": employer_id,
            "actor_email": actor_email,
            "actor_role": actor_role,
            "action": action,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "summary": summary,
            "created_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    del store.audit_logs[300:]
