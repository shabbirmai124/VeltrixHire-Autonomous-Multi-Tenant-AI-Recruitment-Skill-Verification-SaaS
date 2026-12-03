from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.health import build_health_payload
from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from app.schemas.health import HealthResponse


def create_app() -> FastAPI:
    """Create and configure the VeltrixHire FastAPI application."""
    settings = get_settings()

    application = FastAPI(
        title=f"{settings.app_name} API",
        version=settings.app_version,
        description=(
            "Autonomous Multi-Tenant AI Recruitment & Skill-Verification Engine"
        ),
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(api_router, prefix="/api/v1")

    @application.get("/", tags=["health"])
    async def root(cfg: Settings = Depends(get_settings)) -> dict[str, str]:
        return {
            "service": cfg.app_name,
            "version": cfg.app_version,
            "health": "/health",
            "docs": "/docs",
        }

    @application.get("/health", response_model=HealthResponse, tags=["health"])
    async def root_health(cfg: Settings = Depends(get_settings)) -> HealthResponse:
        return build_health_payload(cfg)

    return application


app = create_app()
