from fastapi import Depends, HTTPException, status
from google import genai
from supabase import Client, create_client

from app.core.config import Settings, get_settings


def build_supabase_admin_client(settings: Settings | None = None) -> Client:
    """Create a Supabase admin client using the backend service role key."""
    cfg = settings or get_settings()
    if not cfg.supabase_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Supabase is not configured. Set SUPABASE_URL and "
                "SUPABASE_SERVICE_ROLE_KEY in backend/.env."
            ),
        )
    return create_client(cfg.supabase_url, cfg.supabase_service_role_key)


def build_genai_client(settings: Settings | None = None) -> genai.Client:
    """Create a Google GenAI SDK client using GEMINI_API_KEY."""
    cfg = settings or get_settings()
    if not cfg.gemini_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Gemini API is not configured. Set GEMINI_API_KEY in backend/.env."
            ),
        )
    return genai.Client(api_key=cfg.gemini_api_key)


def get_supabase_admin_client(
    settings: Settings = Depends(get_settings),
) -> Client:
    """FastAPI dependency returning a configured Supabase admin client."""
    return build_supabase_admin_client(settings)


def get_genai_client(
    settings: Settings = Depends(get_settings),
) -> genai.Client:
    """FastAPI dependency returning a configured Google GenAI client."""
    return build_genai_client(settings)
