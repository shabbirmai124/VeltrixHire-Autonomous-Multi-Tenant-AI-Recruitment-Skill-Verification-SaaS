from __future__ import annotations

import time
from collections import defaultdict, deque

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1_router import v1_router
from app.core.config import get_settings

settings = get_settings()

app = FastAPI(
    title=f"{settings.app_name} API",
    version=settings.app_version,
    description="Autonomous Multi-Tenant AI Recruitment & Skill-Verification SaaS API",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Sliding-window IP rate limiter (120 req / 60s)
_RATE_WINDOW_SEC = 60.0
_RATE_LIMIT = 120
_IP_BUCKETS: dict[str, deque[float]] = defaultdict(deque)


@app.middleware("http")
async def sliding_window_rate_limit(request: Request, call_next):
    if request.url.path in {"/health", "/api/v1/health"}:
        return await call_next(request)

    client_ip = request.client.host if request.client else "unknown"
    now = time.monotonic()
    bucket = _IP_BUCKETS[client_ip]
    while bucket and (now - bucket[0]) > _RATE_WINDOW_SEC:
        bucket.popleft()

    if len(bucket) >= _RATE_LIMIT:
        return JSONResponse(
            status_code=429,
            content={"detail": "Rate limit exceeded. Please retry in a moment."},
        )
    bucket.append(now)
    return await call_next(request)


@app.get("/health", tags=["health"])
def root_health():
    return {
        "status": "ok",
        "app_name": settings.app_name,
        "version": settings.app_version,
        "environment": settings.environment,
        "integrations": {
            "supabase_configured": settings.supabase_configured,
            "gemini_configured": settings.gemini_configured,
        },
    }


app.include_router(v1_router)
