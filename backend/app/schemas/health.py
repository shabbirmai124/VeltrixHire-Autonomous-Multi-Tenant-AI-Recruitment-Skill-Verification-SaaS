from pydantic import BaseModel


class IntegrationStatus(BaseModel):
    """Availability flags for external cloud integrations."""

    supabase_configured: bool
    gemini_configured: bool


class HealthResponse(BaseModel):
    """Health check payload returned by /health and /api/v1/health."""

    status: str
    app_name: str
    version: str
    environment: str
    integrations: IntegrationStatus
