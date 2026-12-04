from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.security import ApiHttpError
from app.routers import assessments, jobs, public, workspace


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=f"{settings.app_name} API",
        version=settings.app_version,
        description="Autonomous Multi-Tenant AI Recruitment & Live Skill-Verification Engine (Python FastAPI)",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(ApiHttpError)
    async def api_http_error_handler(_request: Request, exc: ApiHttpError):
        return JSONResponse({"detail": exc.detail}, status_code=exc.status)

    @app.get("/health")
    async def root_health():
        return await public.v1_health()

    app.include_router(public.router)
    app.include_router(jobs.router)
    app.include_router(assessments.router)
    app.include_router(workspace.router)
    return app


app = create_app()
