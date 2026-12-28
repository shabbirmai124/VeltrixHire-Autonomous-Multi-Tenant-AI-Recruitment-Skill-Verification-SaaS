from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import time
import uuid
from dataclasses import dataclass
from threading import Lock
from typing import Any
from urllib.parse import unquote, urlparse

from app.core.config import get_settings

LOCAL_SESSION_COOKIE = "veltrix_local_session"
SESSION_TTL_SECONDS = 60 * 60 * 24 * 7

_CSV_FORMULA_RE = re.compile(r"^[=+\-@\t\r]")
_REVOKED_LOCK = Lock()
_REVOKED_TOKENS: dict[str, int] = {}
_DELETED_EMPLOYERS: set[str] = set()


class ApiHttpError(Exception):
    def __init__(self, status: int, detail: str) -> None:
        super().__init__(detail)
        self.status = status
        self.detail = detail


@dataclass
class AuthenticatedEmployer:
    id: str
    actor_user_id: str
    email: str
    actor_email: str
    company_name: str
    role: str  # "owner" | "recruiter" | "reviewer"
    plan_tier: str
    max_screenings: int
    screenings_used: int
    calendly_url: str | None


def sanitize_external_url(raw_url: str | None) -> str | None:
    if not raw_url:
        return None
    trimmed = raw_url.strip()
    if not trimmed:
        return None
    try:
        parsed = urlparse(trimmed)
    except Exception:
        return None
    if parsed.scheme.lower() in {"http", "https"} and parsed.netloc:
        return trimmed
    return None


def escape_csv_cell(val: Any) -> str:
    raw = "" if val is None else str(val)
    safe = f"'{raw}" if _CSV_FORMULA_RE.match(raw) else raw
    escaped = safe.replace('"', '""')
    return f'"{escaped}"'


def hash_local_password(password: str, salt_hex: str | None = None) -> tuple[str, str]:
    salt = bytes.fromhex(salt_hex) if salt_hex else os.urandom(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=16384,
        r=8,
        p=1,
        dklen=64,
    )
    return salt.hex(), derived.hex()


def verify_local_password(password: str, salt_hex: str, expected_hash_hex: str) -> bool:
    try:
        _, derived_hex = hash_local_password(password, salt_hex)
        return hmac.compare_digest(
            bytes.fromhex(derived_hex),
            bytes.fromhex(expected_hash_hex),
        )
    except Exception:
        return False


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(text: str) -> bytes:
    pad = "=" * ((4 - len(text) % 4) % 4)
    return base64.urlsafe_b64decode(text + pad)


def mark_employer_deleted(employer_id: str) -> None:
    if employer_id:
        with _REVOKED_LOCK:
            _DELETED_EMPLOYERS.add(employer_id)


def clear_deleted_employer_marker(employer_id: str) -> None:
    if employer_id:
        with _REVOKED_LOCK:
            _DELETED_EMPLOYERS.discard(employer_id)


def is_employer_deleted(employer_id: str) -> bool:
    with _REVOKED_LOCK:
        return employer_id in _DELETED_EMPLOYERS


def sign_local_session_token(payload: dict[str, Any]) -> str:
    settings = get_settings()
    employer_id = str(payload.get("employer_id", ""))
    if employer_id:
        clear_deleted_employer_marker(employer_id)
    full_payload = {
        **payload,
        "jti": str(uuid.uuid4()),
        "exp": int(time.time()) + SESSION_TTL_SECONDS,
    }
    body = _b64url_encode(json.dumps(full_payload, separators=(",", ":")).encode("utf-8"))
    sig = _b64url_encode(
        hmac.new(
            settings.local_session_secret.encode("utf-8"),
            body.encode("utf-8"),
            hashlib.sha256,
        ).digest()
    )
    return f"{body}.{sig}"


def verify_local_session_token(token: str) -> dict[str, Any] | None:
    if not token or "." not in token:
        return None
    try:
        body, sig = token.split(".", 1)
    except ValueError:
        return None
    settings = get_settings()
    expected_sig = _b64url_encode(
        hmac.new(
            settings.local_session_secret.encode("utf-8"),
            body.encode("utf-8"),
            hashlib.sha256,
        ).digest()
    )
    if not hmac.compare_digest(sig.encode("utf-8"), expected_sig.encode("utf-8")):
        return None
    try:
        payload = json.loads(_b64url_decode(body).decode("utf-8"))
    except Exception:
        return None
    now = int(time.time())
    if not isinstance(payload, dict):
        return None
    exp = payload.get("exp")
    jti = payload.get("jti")
    emp_id = payload.get("employer_id")
    # FastAPI issues Unix seconds. Never accept a millisecond expiry as seconds.
    if type(exp) is not int or not now < exp <= now + SESSION_TTL_SECONDS:
        return None
    if not isinstance(jti, str) or not jti or not isinstance(emp_id, str) or not emp_id:
        return None
    with _REVOKED_LOCK:
        if jti in _REVOKED_TOKENS:
            return None
        if emp_id in _DELETED_EMPLOYERS:
            return None
    return payload


def revoke_local_session_token(token: str | None) -> bool:
    if not token:
        return False
    payload = verify_local_session_token(token)
    if not payload:
        return False
    jti = payload["jti"]
    exp = payload["exp"]
    now = int(time.time())
    with _REVOKED_LOCK:
        if len(_REVOKED_TOKENS) > 500:
            expired_keys = [k for k, v in _REVOKED_TOKENS.items() if v <= now]
            for k in expired_keys:
                _REVOKED_TOKENS.pop(k, None)
        _REVOKED_TOKENS[jti] = exp
    return True


def extract_cookie_value(cookie_header: str | None, name: str) -> str | None:
    if not cookie_header:
        return None
    for part in cookie_header.split(";"):
        if "=" not in part:
            continue
        k, v = part.split("=", 1)
        if k.strip() == name:
            return unquote(v.strip())
    return None


def extract_bearer_token(auth_header: str | None) -> str | None:
    if not auth_header or not auth_header.lower().startswith("bearer "):
        return None
    return auth_header[7:].strip() or None


def extract_local_session_token(
    auth_header: str | None, cookie_header: str | None = None
) -> str | None:
    # An explicit credential must stand on its own, including when invalid.
    if auth_header is not None:
        return extract_bearer_token(auth_header)
    return extract_cookie_value(cookie_header, LOCAL_SESSION_COOKIE)


def require_role(employer: AuthenticatedEmployer, *allowed: str) -> None:
    if employer.role not in allowed:
        raise ApiHttpError(
            403,
            f"Action requires one of roles {list(allowed)}; your workspace role is '{employer.role}'.",
        )


def assert_cookie_mutation_safe(
    x_requested_with: str | None,
    origin: str | None,
    expected_host: str | None,
) -> None:
    clean_expected = (expected_host or "").split(",")[0].strip().lower()
    if origin:
        try:
            parsed = urlparse(origin)
            origin_host = parsed.netloc.lower()
        except ValueError as exc:
            raise ApiHttpError(403, "Malformed Origin header.") from exc
        if (
            parsed.scheme not in {"http", "https"}
            or not origin_host
            or origin_host != clean_expected
        ):
            raise ApiHttpError(403, "Cross-origin state-changing request rejected.")
        return

    if (x_requested_with or "").lower() != "xmlhttprequest":
        raise ApiHttpError(
            403,
            "Missing X-Requested-With header or matching Origin for session mutation.",
        )
