from __future__ import annotations

import logging
import uuid

from fastapi import FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.security import ApiHttpError
from app.routers import assessments, jobs, public, workspace

logger = logging.getLogger("veltrixhire.api")

def _build_csp_header(is_prod: bool) -> str:
    script_src = (
        "script-src 'self' 'unsafe-inline'"
        if is_prod
        else "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
    )
    return "; ".join(
        [
            "default-src 'self'",
            script_src,
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob: https:",
            "font-src 'self' data:",
            "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
            "frame-ancestors 'self' https://aistudio.google.com https://*.aistudio.google.com https://*.googleusercontent.com https://*.run.app https://*.cloudworkstations.dev",
            "base-uri 'self'",
            "form-action 'self'",
        ]
    )


def create_app() -> FastAPI:
    settings = get_settings()
    is_prod = settings.environment.lower() == "production"
    csp_header = _build_csp_header(is_prod)
    app = FastAPI(
        title=f"{settings.app_name} API",
        version=settings.app_version,
        description="Autonomous Multi-Tenant AI Recruitment & Live Skill-Verification Engine (Python FastAPI)",
        docs_url=None if is_prod else "/docs",
        redoc_url=None if is_prod else "/redoc",
        openapi_url=None if is_prod else "/openapi.json",
    )

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        if request.url.path == "/api/auth/local":
            response.headers["Cache-Control"] = "no-store"
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault(
            "Referrer-Policy", "strict-origin-when-cross-origin"
        )
        response.headers.setdefault(
            "Permissions-Policy", "camera=(), microphone=(), geolocation=()"
        )
        response.headers.setdefault(
            "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
        )
        response.headers.setdefault("Content-Security-Policy", csp_header)
        return response

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
    )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(request: Request, exc: RequestValidationError):
        # Validation details can include raw input, even the entire login body.
        if request.url.path == "/api/auth/local":
            return JSONResponse({"detail": "Invalid authentication request."}, status_code=422)
        return await request_validation_exception_handler(request, exc)

    @app.exception_handler(ApiHttpError)
    async def api_http_error_handler(_request: Request, exc: ApiHttpError):
        return JSONResponse({"detail": exc.detail}, status_code=exc.status)

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception):
        correlation_id = str(uuid.uuid4())
        logger.error(
            "[%s] Unhandled exception: %s", correlation_id, type(exc).__name__
        )
        return JSONResponse(
            {"detail": "Internal server error.", "correlation_id": correlation_id},
            status_code=500,
        )

    @app.get("/health")
    async def root_health():
        return await public.v1_health()

    app.include_router(public.router)
    app.include_router(jobs.router)
    app.include_router(assessments.router)
    app.include_router(workspace.router)
    return app


app = create_app()
