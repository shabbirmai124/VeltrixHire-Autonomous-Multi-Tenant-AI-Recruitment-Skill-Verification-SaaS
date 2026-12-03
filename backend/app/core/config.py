from functools import lru_cache

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables and .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    app_name: str = "VeltrixHire"
    app_version: str = "0.2.0"
    environment: str = "development"
    frontend_origin: str = Field(
        default="http://localhost:3000",
        validation_alias=AliasChoices(
            "FRONTEND_ORIGIN", "FRONTEND_URL", "ALLOWED_ORIGINS"
        ),
    )
    app_public_url: str = "http://localhost:3000"

    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = Field(
        default="",
        validation_alias=AliasChoices(
            "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_KEY"
        ),
    )
    supabase_storage_bucket: str = "resumes"

    gemini_api_key: str = ""
    gemini_flash_model: str = "gemini-2.5-flash"
    gemini_embedding_model: str = "gemini-embedding-001"
    embedding_dimensions: int = 768

    stripe_payment_link: str = ""
    resend_api_key: str = ""
    resend_from_email: str = "VeltrixHire <noreply@veltrixhire.com>"
    e2b_api_key: str = ""
    langfuse_public_key: str = ""
    langfuse_secret_key: str = ""
    langfuse_host: str = "https://cloud.langfuse.com"

    assessment_time_limit_seconds: int = 720
    assessment_grace_seconds: int = 30
    rate_limit_apply_per_minute: int = 12
    rate_limit_ai_per_minute: int = 24

    @property
    def cors_origins(self) -> list[str]:
        """Parse comma-separated frontend origins for CORS."""
        return [
            origin.strip()
            for origin in self.frontend_origin.split(",")
            if origin.strip()
        ]

    @property
    def supabase_configured(self) -> bool:
        """Whether minimum Supabase credentials are present."""
        return bool(
            self.supabase_url.strip() and self.supabase_service_role_key.strip()
        )

    @property
    def gemini_configured(self) -> bool:
        """Whether a Gemini API key is configured."""
        return bool(self.gemini_api_key.strip())


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
