from __future__ import annotations

import os
import secrets
from dataclasses import dataclass
from functools import lru_cache

_EPHEMERAL_SESSION_SECRET = secrets.token_hex(32)


@dataclass(frozen=True)
class Settings:
    app_name: str
    app_version: str
    environment: str
    frontend_origin: str
    app_public_url: str
    supabase_url: str
    supabase_anon_key: str
    supabase_service_role_key: str
    supabase_storage_bucket: str
    gemini_api_key: str
    gemini_flash_model: str
    gemini_reasoning_model: str
    gemini_embedding_model: str
    embedding_dimensions: int
    ai_request_timeout_seconds: float
    ai_max_retries: int
    e2b_api_key: str
    resend_api_key: str
    resend_from_email: str
    stripe_payment_link: str
    local_session_secret: str

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key)

    @property
    def gemini_configured(self) -> bool:
        return bool(self.gemini_api_key)

    @property
    def cors_origins(self) -> list[str]:
        raw = [
            item.strip()
            for item in (
                f"{self.frontend_origin},{self.app_public_url},http://localhost:3000,http://127.0.0.1:3000"
            ).split(",")
            if item.strip()
        ]
        seen: list[str] = []
        for origin in raw:
            if origin not in seen:
                seen.append(origin)
        return seen


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    dims_raw = (
        os.getenv("AI_EMBEDDING_DIMENSIONS")
        or os.getenv("EMBEDDING_DIMENSIONS")
        or "768"
    ).strip() or "768"
    try:
        dims = int(dims_raw)
    except ValueError:
        dims = 768

    try:
        timeout_sec = max(1.0, float(os.getenv("AI_REQUEST_TIMEOUT_SECONDS", "20")))
    except ValueError:
        timeout_sec = 20.0

    try:
        max_retries = max(0, min(3, int(os.getenv("AI_MAX_RETRIES", "1"))))
    except ValueError:
        max_retries = 1

    environment = os.getenv("ENVIRONMENT", "development").strip() or "development"
    supabase_service_role_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    configured_session_secret = os.getenv("LOCAL_SESSION_SECRET", "").strip()

    if environment.lower() == "production" and not supabase_service_role_key:
        if len(configured_session_secret) < 32:
            raise RuntimeError(
                "ENVIRONMENT=production requires LOCAL_SESSION_SECRET (min 32 characters) when running without Supabase Auth."
            )

    # Never reuse the Supabase service role key as an HMAC session signing secret.
    local_session_secret = configured_session_secret or _EPHEMERAL_SESSION_SECRET

    fast_model = (
        os.getenv("AI_MODEL_FAST")
        or os.getenv("GEMINI_FLASH_MODEL")
        or "gemini-3.5-flash-lite"
    ).strip() or "gemini-3.5-flash-lite"
    reasoning_model = (
        os.getenv("AI_MODEL_REASONING")
        or os.getenv("GEMINI_FLASH_MODEL")
        or "gemini-helium"
    ).strip() or "gemini-helium"
    embed_model = (
        os.getenv("AI_EMBEDDING_MODEL")
        or os.getenv("GEMINI_EMBEDDING_MODEL")
        or "gemini-embedding-2"
    ).strip() or "gemini-embedding-2"

    return Settings(
        app_name=os.getenv("APP_NAME", "VeltrixHire").strip() or "VeltrixHire",
        app_version=os.getenv("APP_VERSION", "0.3.0").strip() or "0.3.0",
        environment=environment,
        frontend_origin=os.getenv("FRONTEND_ORIGIN", "http://localhost:3000").strip(),
        app_public_url=os.getenv("APP_PUBLIC_URL", "http://localhost:3000").strip(),
        supabase_url=(
            os.getenv("SUPABASE_URL") or os.getenv("NEXT_PUBLIC_SUPABASE_URL") or ""
        ).strip(),
        supabase_anon_key=(
            os.getenv("SUPABASE_ANON_KEY")
            or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY")
            or os.getenv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")
            or ""
        ).strip(),
        supabase_service_role_key=supabase_service_role_key,
        supabase_storage_bucket=os.getenv("SUPABASE_STORAGE_BUCKET", "resumes").strip()
        or "resumes",
        gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
        gemini_flash_model=fast_model,
        gemini_reasoning_model=reasoning_model,
        gemini_embedding_model=embed_model,
        embedding_dimensions=dims,
        ai_request_timeout_seconds=timeout_sec,
        ai_max_retries=max_retries,
        e2b_api_key=os.getenv("E2B_API_KEY", "").strip(),
        resend_api_key=os.getenv("RESEND_API_KEY", "").strip(),
        resend_from_email=os.getenv(
            "RESEND_FROM_EMAIL", "VeltrixHire <onboarding@resend.dev>"
        ).strip(),
        stripe_payment_link=os.getenv("STRIPE_PAYMENT_LINK", "").strip(),
        local_session_secret=local_session_secret,
    )
