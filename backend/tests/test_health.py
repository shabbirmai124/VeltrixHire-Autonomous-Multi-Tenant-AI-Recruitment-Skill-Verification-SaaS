from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import create_app


def test_root_and_health_endpoints_default(monkeypatch) -> None:
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    get_settings.cache_clear()

    client = TestClient(create_app())

    root_resp = client.get("/")
    assert root_resp.status_code == 200
    assert root_resp.json()["service"] == "VeltrixHire"

    for path in ("/health", "/api/v1/health"):
        resp = client.get(path)
        assert resp.status_code == 200
        payload = resp.json()
        assert payload["status"] == "ok"
        assert payload["app_name"] == "VeltrixHire"
        assert payload["integrations"]["supabase_configured"] is False
        assert payload["integrations"]["gemini_configured"] is False


def test_health_reports_configured_integrations(monkeypatch) -> None:
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "test-service-key")
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    get_settings.cache_clear()

    client = TestClient(create_app())
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    payload = resp.json()
    assert payload["integrations"]["supabase_configured"] is True
    assert payload["integrations"]["gemini_configured"] is True

    get_settings.cache_clear()


def test_health_accepts_supabase_service_key_alias(monkeypatch) -> None:
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", "alias-service-key")
    monkeypatch.setenv("ALLOWED_ORIGINS", "https://veltrix.vercel.app")
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    get_settings.cache_clear()

    client = TestClient(create_app())
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.json()["integrations"]["supabase_configured"] is True
    assert get_settings().cors_origins == ["https://veltrix.vercel.app"]

    get_settings.cache_clear()
