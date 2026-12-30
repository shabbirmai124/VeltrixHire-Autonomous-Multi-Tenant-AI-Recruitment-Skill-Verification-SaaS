from __future__ import annotations

import io
import sys
import unittest
import zipfile
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

try:
    from fastapi.testclient import TestClient
    from app.core.security import ApiHttpError, AuthenticatedEmployer, require_role
    from app.main import app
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
        reset_memory_store()
        self.client = TestClient(app)

    def test_owner_billing_request_lifecycle(self) -> None:
        from app.services.store import get_memory_store

        signup = self.client.post("/api/auth/local", json={
            "action": "signup", "email": "owner@example.test", "password": "SamplePass99!",
        })
        self.assertEqual(signup.status_code, 200)
        workspace_id = signup.json()["employer"]["id"]
        headers = {"X-Requested-With": "XMLHttpRequest"}
        path = "/api/v1/billing/upgrade-request"
        payload = {"payment_method": "nagad", "contact_phone": "+880 1700000000",
                   "transaction_reference": "demo-ref", "notes": "Monday"}
        self.assertEqual(self.client.post(path, json=payload).status_code, 403)
        created = self.client.post(path, json=payload, headers=headers)
        self.assertEqual(created.status_code, 201)
        self.assertNotIn("contact_phone", created.json())
        store = get_memory_store()
        self.assertEqual(store.billing_requests[0]["employer_id"], workspace_id)
        self.assertEqual(store.billing_requests[0]["notes"], "Monday")
        self.assertEqual(self.client.post(path, json=payload, headers=headers).status_code, 409)
        status = self.client.get("/api/v1/billing/status").json()
        self.assertEqual(status["pending_request_id"], created.json()["id"])
        self.assertEqual(status["plan_tier"], "free_pilot")
        self.assertIsNone(status["stripe_payment_link"])
        self.assertEqual(self.client.delete("/api/v1/account", headers=headers).status_code, 200)
        self.assertEqual(store.billing_requests, [])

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

    def test_public_demo_only_contains_synthetic_fixtures(self) -> None:
        from app.services.store import get_memory_store

        store = get_memory_store()
        applicant = next(iter(store.applications.values()))
        applicant["candidate_name"] = "Private applicant"
        store.notes[applicant["id"]] = [{"text": "Private reviewer note"}]
        response = self.client.get("/api/v1/demo/workspace")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["read_only"])
        self.assertNotIn("Private applicant", response.text)
        self.assertNotIn("Private reviewer note", response.text)
        self.assertEqual(response.json()["notes"], {})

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

    def test_auth_csrf_jobs_candidates_audit_and_live_python_assessment(self) -> None:
        login = self.client.post("/api/auth/local", json={"action": "demo"})
        self.assertEqual(login.status_code, 200)
        self.assertTrue(login.json()["authenticated"])
        self.assertIn("token", login.json())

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
