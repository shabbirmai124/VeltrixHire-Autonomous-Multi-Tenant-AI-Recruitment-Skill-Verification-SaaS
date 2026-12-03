from datetime import datetime, timezone
import logging
import uuid

import httpx
from supabase import Client

from app.core.config import Settings

logger = logging.getLogger(__name__)

# Conservative reference pricing per 1M tokens (USD) for observability tracking
_MODEL_PRICING_PER_1M: dict[str, tuple[float, float]] = {
    "gemini-2.5-flash": (0.15, 0.60),
    "gemini-embedding-001": (0.02, 0.0),
}


def estimate_cost_usd(
    model: str, prompt_tokens: int, completion_tokens: int
) -> float:
    """Compute estimated USD token cost for observability dashboards."""
    in_rate, out_rate = _MODEL_PRICING_PER_1M.get(model, (0.15, 0.60))
    cost = ((prompt_tokens * in_rate) + (completion_tokens * out_rate)) / 1_000_000.0
    return round(cost, 6)


async def emit_langfuse_trace(
    settings: Settings,
    trace_id: str,
    operation: str,
    model: str,
    prompt_tokens: int,
    completion_tokens: int,
    latency_ms: int,
    metadata: dict,
) -> None:
    """Forward AI generation trace to Langfuse ingestion API when keys are set."""
    pub = settings.langfuse_public_key.strip()
    sec = settings.langfuse_secret_key.strip()
    if not pub or not sec:
        return

    now_iso = datetime.now(timezone.utc).isoformat()
    payload = {
        "batch": [
            {
                "id": str(uuid.uuid4()),
                "type": "trace-create",
                "timestamp": now_iso,
                "body": {
                    "id": trace_id,
                    "name": f"veltrixhire.{operation}",
                    "metadata": metadata,
                },
            },
            {
                "id": str(uuid.uuid4()),
                "type": "generation-create",
                "timestamp": now_iso,
                "body": {
                    "id": str(uuid.uuid4()),
                    "traceId": trace_id,
                    "name": operation,
                    "model": model,
                    "usage": {
                        "input": prompt_tokens,
                        "output": completion_tokens,
                        "total": prompt_tokens + completion_tokens,
                    },
                    "metadata": {"latency_ms": latency_ms, **metadata},
                },
            },
        ]
    }
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            await client.post(
                f"{settings.langfuse_host.rstrip('/')}/api/public/ingestion",
                auth=(pub, sec),
                json=payload,
            )
    except Exception as exc:
        logger.debug("Langfuse trace dispatch skipped: %s", exc)


def record_ai_trace(
    supabase: Client,
    *,
    employer_id: str | None,
    job_id: str | None = None,
    application_id: str | None = None,
    operation: str,
    model: str,
    prompt_tokens: int = 0,
    completion_tokens: int = 0,
    latency_ms: int = 0,
    status: str = "ok",
    error_message: str | None = None,
) -> None:
    """Persist structured AI trace row into Supabase ai_traces (non-fatal)."""
    total_tokens = max(0, prompt_tokens) + max(0, completion_tokens)
    cost = estimate_cost_usd(model, max(0, prompt_tokens), max(0, completion_tokens))
    row = {
        "employer_id": employer_id,
        "job_id": job_id,
        "application_id": application_id,
        "operation": operation,
        "model": model,
        "prompt_tokens": max(0, prompt_tokens),
        "completion_tokens": max(0, completion_tokens),
        "total_tokens": total_tokens,
        "estimated_cost_usd": cost,
        "latency_ms": max(0, latency_ms),
        "status": status,
        "error_message": error_message,
    }
    try:
        supabase.table("ai_traces").insert(row).execute()
    except Exception as exc:
        logger.debug("ai_traces insert skipped: %s", exc)
