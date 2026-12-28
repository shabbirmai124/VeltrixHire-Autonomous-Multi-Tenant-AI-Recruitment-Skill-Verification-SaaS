from __future__ import annotations

import io
import os
import sys
import unittest
import zipfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

try:
    from fastapi.testclient import TestClient

    from app.core.config import get_settings
    from app.core.rate_limit import reset_rate_limits
    from app.core.security import (
        LOCAL_SESSION_COOKIE,
        SESSION_TTL_SECONDS,
        ApiHttpError,
        AuthenticatedEmployer,
        require_role,
        sign_local_session_token,
        verify_local_session_token,
    )
    from app.main import app
    from app.services import team
    from app.services.demo_data import DEMO_JOB_BACKEND_ID, DEMO_PENDING_ASSESSMENT_ID
    from app.services.store import reset_memory_store

    FASTAPI_AVAILABLE = True
except ImportError:  # pragma: no cover - active in minimal stdlib-only local environments
    FASTAPI_AVAILABLE = False


def _build_minimal_docx(text: str) -> bytes:
    xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body>"
        "</w:document>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("word/document.xml", xml.encode("utf-8"))
    return buf.getvalue()


@unittest.skipUnless(FASTAPI_AVAILABLE, "FastAPI is not installed in minimal stdlib runtime")
class FastAPIIntegrationTests(unittest.TestCase):
    def setUp(self) -> None:
        reset_rate_limits()
        reset_memory_store()
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def test_health_and_demo_workspace(self) -> None:
        res = self.client.get("/health")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "ok")
        self.assertEqual(res.json()["runtime"], "python-fastapi")

        demo = self.client.get("/api/v1/demo/workspace")
        self.assertEqual(demo.status_code, 200)
        payload = demo.json()
        self.assertEqual(payload["company_name"], "Acme Cloud Systems")
        self.assertEqual(len(payload["jobs"]), 3)
        total = sum(j["applicant_count"] for j in payload["jobs"])
        self.assertEqual(total, 14)

        public_jobs = self.client.get("/api/v1/public/jobs")
        self.assertEqual(public_jobs.status_code, 200)
        self.assertGreaterEqual(len(public_jobs.json()), 3)

        job_detail = self.client.get(f"/api/v1/public/jobs/{DEMO_JOB_BACKEND_ID}")
        self.assertEqual(job_detail.status_code, 200)
        self.assertIn("Backend", job_detail.json()["title"])

    def test_security_and_rbac_guards(self) -> None:
        self.assertEqual(self.client.get("/api/v1/jobs").status_code, 401)
        self.assertEqual(self.client.get("/api/v1/analytics/overview").status_code, 401)
        self.assertEqual(self.client.get("/api/v1/billing/status").status_code, 401)

        reviewer = AuthenticatedEmployer(
            id="emp-1",
            actor_user_id="user-2",
            actor_email="rev@acme.dev",
            role="reviewer",
            email="rev@acme.dev",
            company_name="Acme",
            plan_tier="free_pilot",
            max_screenings=15,
            screenings_used=0,
            calendly_url=None,
        )
        with self.assertRaises(ApiHttpError) as ctx:
            require_role(reviewer, "owner", "recruiter")
        self.assertEqual(ctx.exception.status, 403)

    def test_local_cookie_lifecycle(self) -> None:
        path = "/api/auth/local"
        headers = {"X-Requested-With": "XMLHttpRequest"}
        credentials = {"email": "owner@example.test", "password": "sample-only-123"}
        for action in ("signup", "login"):
            with self.subTest(action=action):
                res = self.client.post(
                    path, json={"action": action, **credentials}, headers=headers
                )
                self.assertEqual(res.status_code, 200)
                self.assertNotIn("token", res.json())
                self.assertNotIn(credentials["password"], res.text)
                self.assertIn("HttpOnly", res.headers["set-cookie"])
                self.assertIn(f"Max-Age={SESSION_TTL_SECONDS}", res.headers["set-cookie"])
                token = res.cookies[LOCAL_SESSION_COOKIE]
                self.assertNotIn(token, res.text)
                session = self.client.get(path)
                self.assertTrue(session.json()["authenticated"])
                self.assertEqual(session.headers["cache-control"], "no-store")
                self.assertEqual(self.client.get("/api/v1/jobs").status_code, 200)

                denied = self.client.post(path, json={"action": "logout"})
                self.assertEqual(denied.status_code, 403)
                logout = self.client.post(path, json={"action": "logout"}, headers=headers)
                self.assertEqual(logout.status_code, 200)
                self.assertNotIn(LOCAL_SESSION_COOKIE, self.client.cookies)
                self.assertFalse(self.client.get(path).json()["authenticated"])
                self.assertIsNone(verify_local_session_token(token))

    def test_local_auth_request_guards(self) -> None:
        path = "/api/auth/local"
        self.assertEqual(self.client.post(path, json={"action": "demo"}).status_code, 403)
        rejected = self.client.post(
            path,
            json={"action": "demo"},
            headers={"Origin": "https://other.example", "X-Requested-With": "XMLHttpRequest"},
        )
        self.assertEqual(rejected.status_code, 403)
        self.assertNotIn("set-cookie", rejected.headers)
        malformed = self.client.post(
            path,
            json={"action": "login", "password": ["sensitive-input"]},
            headers={"Origin": "http://testserver"},
        )
        self.assertEqual(malformed.status_code, 422)
        self.assertNotIn("sensitive-input", malformed.text)
        self.assertEqual(malformed.headers["cache-control"], "no-store")

    def test_expiry_and_explicit_authorization(self) -> None:
        path = "/api/auth/local"
        res = self.client.post(
            path, json={"action": "demo"}, headers={"Origin": "http://testserver"}
        )
        token = res.cookies[LOCAL_SESSION_COOKIE]
        for invalid in ("Bearer invalid", "Bearer ", "Basic invalid"):
            headers = {"Authorization": invalid}
            self.assertEqual(self.client.get("/api/v1/jobs", headers=headers).status_code, 401)
            self.assertFalse(self.client.get(path, headers=headers).json()["authenticated"])
        self.client.cookies.clear()
        auth = {"Authorization": f"Bearer {token}"}
        self.assertEqual(self.client.get("/api/v1/jobs", headers=auth).status_code, 200)
        expires = verify_local_session_token(token)["exp"]
        # Next.js timestamps are in milliseconds. Simulate a signed token with that unit.
        with patch("app.core.security.time.time", return_value=expires * 1000):
            foreign_token = sign_local_session_token({"employer_id": "sample"})
        self.assertIsNone(verify_local_session_token(foreign_token))
        with patch("app.core.security.time.time", return_value=expires):
            self.assertEqual(self.client.get("/api/v1/jobs", headers=auth).status_code, 401)

    def test_supabase_mode_never_falls_back_to_a_local_session(self) -> None:
        path = "/api/auth/local"
        headers = {"X-Requested-With": "XMLHttpRequest"}
        self.client.post(path, json={"action": "demo"}, headers=headers)
        self.assertTrue(self.client.get(path).json()["authenticated"])
        self.addCleanup(get_settings.cache_clear)
        with (
            patch.dict(
                os.environ,
                {
                    "SUPABASE_URL": "https://project.example",
                    "SUPABASE_SERVICE_ROLE_KEY": "unit-test",
                },
            ),
            patch("app.services.auth_dep.get_supabase_admin_client") as admin,
        ):
            get_settings.cache_clear()
            self.assertNotEqual(get_settings().local_session_secret, "unit-test")
            self.assertEqual(
                self.client.get(path).json(), {"authenticated": False, "mode": "supabase"}
            )
            self.assertEqual(
                self.client.post(path, json={"action": "demo"}, headers=headers).status_code, 400
            )
            self.assertEqual(self.client.get("/api/v1/jobs").status_code, 401)
            auth = {"Authorization": "Bearer test-access-token"}
            admin.return_value = None
            self.assertEqual(self.client.get("/api/v1/jobs", headers=auth).status_code, 503)
            provider = Mock()
            admin.return_value = provider

            class InvalidSession(Exception):
                status = 401

            provider.auth.get_user.side_effect = InvalidSession("provider diagnostic")
            rejected = self.client.get("/api/v1/jobs", headers=auth)
            self.assertEqual(rejected.status_code, 401)
            self.assertNotIn("provider diagnostic", rejected.text)
            provider.auth.get_user.side_effect = TimeoutError("provider timeout")
            self.assertEqual(self.client.get("/api/v1/jobs", headers=auth).status_code, 503)
            provider.table.assert_not_called()
            provider.auth.get_user.side_effect = None
            provider.auth.get_user.return_value = SimpleNamespace(
                user=SimpleNamespace(id="employer-1", email="owner@example.test")
            )
            table = Mock()
            members = Mock()
            provider.table.side_effect = {
                "employer_members": members,
                "employers": table,
            }.__getitem__
            query = members.select.return_value.eq.return_value.eq.return_value.limit.return_value
            query.execute.return_value.data = []
            profile = table.select.return_value.eq.return_value.maybe_single.return_value
            profile.execute.return_value.data = {"id": "employer-1"}
            jobs = self.client.get("/api/v1/jobs", headers=auth)
            self.assertEqual(jobs.status_code, 200)
            self.assertEqual(jobs.json(), [])
            provider.auth.get_user.assert_called_with("test-access-token")
            table.select.return_value.eq.assert_called_once_with("id", "employer-1")

            members.select.return_value.eq.assert_called_once_with("user_id", "employer-1")
            members.select.return_value.eq.return_value.eq.assert_called_once_with(
                "status", "active"
            )

            self.assertEqual(self.client.delete("/api/v1/account", headers=auth).status_code, 501)
            membership = {"employer_id": "workspace-2", "role": "reviewer"}
            query.execute.return_value.data = [membership]
            profile.execute.return_value.data = {"id": "workspace-2"}
            settings = self.client.get("/api/v1/team/settings", headers=auth)
            self.assertEqual(settings.json()["role"], "reviewer")
            self.assertEqual(settings.json()["id"], "workspace-2")
            invite = {"email": "member@example.test", "role": "reviewer"}
            for role in ("reviewer", "recruiter"):
                membership["role"] = role
                denied = self.client.post("/api/v1/team/invite", headers=auth, json=invite)
                self.assertEqual(denied.status_code, 403)
            membership["role"] = "owner"
            self.assertEqual(self.client.get("/api/v1/jobs", headers=auth).status_code, 403)
            query.execute.return_value.data = [membership, membership]
            self.assertEqual(self.client.get("/api/v1/jobs", headers=auth).status_code, 409)
            query.execute.side_effect = TimeoutError()
            self.assertEqual(self.client.get("/api/v1/jobs", headers=auth).status_code, 503)

    def test_team_changes_are_scoped_to_the_owners_workspace(self) -> None:
        with patch("app.services.team.get_supabase_admin_client") as admin:
            table = admin.return_value.table.return_value
            stored = {
                "id": "member-1",
                "employer_id": "workspace-1",
                "user_id": None,
                "email": "person@example.test",
                "role": "reviewer",
                "status": "invited",
                "created_at": "2026-01-01T00:00:00Z",
            }
            table.insert.return_value.execute.return_value.data = [stored]
            invitation = team.invite("workspace-1", stored["email"], "reviewer")
            self.assertEqual(invitation["status"], "invited")
            self.assertNotIn("user_id", invitation)
            admin.return_value.table.assert_called_with("employer_members")
            for role in ("reviewer", None):
                operation = table.update.return_value if role else table.delete.return_value
                result = operation.eq.return_value.eq.return_value.execute.return_value
                result.data = []
                with self.assertRaises(ApiHttpError) as error:
                    team.change_member("workspace-2", "member-1", role)
                self.assertEqual(error.exception.status, 404)
                operation.eq.assert_called_once_with("employer_id", "workspace-2")
                operation.eq.return_value.eq.assert_called_once_with("id", "member-1")
                result.data = [stored]
                self.assertEqual(team.change_member("workspace-1", "member-1", role), invitation)

    def test_incomplete_provider_config_is_rejected(self) -> None:
        self.addCleanup(get_settings.cache_clear)
        for url, key in (("https://project.example", ""), ("", "unit-test")):
            with patch.dict(
                os.environ,
                {
                    "SUPABASE_URL": url,
                    "NEXT_PUBLIC_SUPABASE_URL": "",
                    "SUPABASE_SERVICE_ROLE_KEY": key,
                },
            ):
                get_settings.cache_clear()
                with self.assertRaisesRegex(RuntimeError, "SUPABASE_URL"):
                    get_settings()

    def test_auth_csrf_jobs_candidates_audit_and_live_python_assessment(self) -> None:
        login = self.client.post(
            "/api/auth/local",
            json={"action": "demo"},
            headers={"X-Requested-With": "XMLHttpRequest"},
        )
        self.assertEqual(login.status_code, 200)
        self.assertTrue(login.json()["authenticated"])
        self.assertNotIn("token", login.json())
        self.assertIn(LOCAL_SESSION_COOKIE, login.cookies)

        # Cookie mutation without X-Requested-With / Origin must return 403
        csrf_fail = self.client.post(
            "/api/v1/applications/bulk-stage",
            json={"application_ids": ["x"], "stage": "Shortlisted"},
        )
        self.assertEqual(csrf_fail.status_code, 403)

        headers = {"X-Requested-With": "XMLHttpRequest"}
        cands = self.client.get("/api/v1/candidates", headers=headers)
        self.assertEqual(cands.status_code, 200)
        self.assertEqual(len(cands.json()), 14)

        audit = self.client.get("/api/v1/audit-logs", headers=headers)
        self.assertEqual(audit.status_code, 200)
        self.assertGreaterEqual(len(audit.json()), 1)

        # Reject invalid resume extension
        bad_ext = self.client.post(
            f"/api/v1/jobs/{DEMO_JOB_BACKEND_ID}/apply",
            data={"candidate_name": "Test", "candidate_email": "bad@example.dev"},
            files={"file": ("resume.txt", b"hello world", "text/plain")},
        )
        self.assertEqual(bad_ext.status_code, 400)

        # Valid DOCX resume application -> full assessment start -> run-code -> submit
        resume_text = (
            "Tariqul Islam\ntariqul.islam@example.dev\n"
            "6+ years building Python, FastAPI, PostgreSQL, pgvector, Redis, and Docker backend microservices. "
            "Architected an idempotent webhook ingestion pipeline handling 15,000 requests per second. "
            "B.Sc. in Computer Science and Engineering."
        )
        docx_bytes = _build_minimal_docx(resume_text)
        apply_res = self.client.post(
            f"/api/v1/jobs/{DEMO_JOB_BACKEND_ID}/apply",
            data={
                "candidate_name": "Tariqul Islam",
                "candidate_email": "tariqul.islam@example.dev",
                "linkedin_github_url": "https://github.com/tariqul",
            },
            files={
                "file": (
                    "tariqul_resume.docx",
                    docx_bytes,
                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                )
            },
        )
        self.assertEqual(apply_res.status_code, 201)
        applied = apply_res.json()
        self.assertTrue(applied["qualified_for_assessment"])
        app_id = applied["application_id"]

        start = self.client.post(f"/api/v1/assessments/{app_id}/start")
        self.assertEqual(start.status_code, 200)
        questions = start.json()["questions"]
        self.assertEqual(len(questions), 3)

        run_code = self.client.post(
            f"/api/v1/assessments/{app_id}/run-code",
            json={
                "language": "python",
                "code": "def score(x: int) -> int:\n    return x * 2\nprint(score(21))",
            },
        )
        self.assertEqual(run_code.status_code, 200)
        self.assertEqual(run_code.json()["execution_mode"], "python3_sandbox")
        self.assertEqual(run_code.json()["stdout"], "42")

        submit_res = self.client.post(
            f"/api/v1/assessments/{app_id}/submit",
            json={
                "answers": [
                    {
                        "question_id": q["id"],
                        "answer": "Use PostgreSQL unique idempotency constraints, bounded retries with exponential backoff, pgvector HNSW tuning, and strict tenant isolation.",
                    }
                    for q in questions
                ],
                "tab_switches": 0,
                "paste_burst_count": 0,
                "sandbox_language": "python",
                "sandbox_code": "def score(x: int) -> int:\n    return x * 2",
            },
        )
        self.assertEqual(submit_res.status_code, 200)
        self.assertEqual(submit_res.json()["status"], "graded")
        self.assertGreater(submit_res.json()["final_score"], 0)

        # Also verify seeded pending demo assessment lobby responds cleanly
        demo_lobby = self.client.get(f"/api/v1/assessments/{DEMO_PENDING_ASSESSMENT_ID}")
        self.assertEqual(demo_lobby.status_code, 200)
        self.assertEqual(demo_lobby.json()["status"], "pending")


if __name__ == "__main__":
    unittest.main()
