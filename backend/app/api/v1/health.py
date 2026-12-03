from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings
from app.schemas.health import HealthResponse, IntegrationStatus

router = APIRouter(tags=["health"])


def build_health_payload(settings: Settings) -> HealthResponse:
    """Assemble standardized health status without exposing secrets."""
    return HealthResponse(
        status="ok",
        app_name=settings.app_name,
        version=settings.app_version,
        environment=settings.environment,
        integrations=IntegrationStatus(
            supabase_configured=settings.supabase_configured,
            gemini_configured=settings.gemini_configured,
        ),
    )


@router.get("/health", response_model=HealthResponse)
async def health_check(settings: Settings = Depends(get_settings)) -> HealthResponse:
    """Return service health and integration configuration status."""
    return build_health_payload(settings)
