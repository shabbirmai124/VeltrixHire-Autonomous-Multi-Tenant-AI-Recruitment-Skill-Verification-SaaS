from __future__ import annotations

import io
import json
import subprocess
import math
import sys
import unittest
import zipfile
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.rate_limit import (  # noqa: E402
    check_sliding_window_rate_limit,
    extract_client_ip,
    reset_rate_limits,
)
from app.core.security import (  # noqa: E402
    clear_deleted_employer_marker,
    escape_csv_cell,
    hash_local_password,
    mark_employer_deleted,
    revoke_local_session_token,
    sanitize_external_url,
    sign_local_session_token,
    verify_local_password,
    verify_local_session_token,
)
from app.services.demo_data import DEMO_EMPLOYER_ID  # noqa: E402
from app.services.pdf_parser import (  # noqa: E402
    ResumeValidationError,
    extract_resume_document,
)
from app.services.sandbox import SandboxValidationError, execute_candidate_code  # noqa: E402
from app.services.vector import (  # noqa: E402
    compute_final_score,
    compute_hybrid_match_score,
    cosine_similarity,
    deterministic_embedding,
    l2_normalize,
    parse_pgvector,
)
from scripts.seed_demo import seed_workspace  # noqa: E402


class PythonBackendCoreTests(unittest.TestCase):
    def setUp(self) -> None:
        reset_rate_limits()

    def test_vector_math_and_scoring_formulas(self) -> None:
        norm = l2_normalize([3.0, 4.0])
        self.assertAlmostEqual(math.hypot(*norm), 1.0, places=6)
        self.assertAlmostEqual(cosine_similarity([1.0, 0.0], [1.0, 0.0]), 1.0, places=6)
        self.assertEqual(cosine_similarity([1.0], [1.0, 2.0]), 0.0)
        self.assertEqual(parse_pgvector("[0.1, 0.2, 0.3]"), [0.1, 0.2, 0.3])

        sim_pct, hybrid = compute_hybrid_match_score(80.0, 0.8)
        self.assertEqual(sim_pct, 80.0)
        self.assertEqual(hybrid, 80.0)
        self.assertEqual(compute_final_score(80.0, 90.0), 86.0)

        emb = deterministic_embedding("Python FastAPI PostgreSQL pgvector")
        self.assertEqual(len(emb), 768)

    def test_security_url_csv_and_scrypt_tokens(self) -> None:
        self.assertEqual(
            sanitize_external_url("https://cal.com/acme/intro"),
            "https://cal.com/acme/intro",
        )
        self.assertIsNone(sanitize_external_url("javascript:alert(1)"))
        self.assertIsNone(sanitize_external_url("data:text/html,<script>1</script>"))
        self.assertEqual(escape_csv_cell("=CMD('calc')"), "\"'=CMD('calc')\"")
        self.assertEqual(escape_csv_cell("+SUM(A1:A2)"), "\"'+SUM(A1:A2)\"")

        salt, pwd_hash = hash_local_password("VeltrixTest2026!")
        self.assertTrue(verify_local_password("VeltrixTest2026!", salt, pwd_hash))
        self.assertFalse(verify_local_password("WrongPass!", salt, pwd_hash))

        token = sign_local_session_token(
            {"employer_id": DEMO_EMPLOYER_ID, "email": "owner@acme.dev", "role": "owner"}
        )
        decoded = verify_local_session_token(token)
        self.assertIsNotNone(decoded)
        assert decoded is not None
        self.assertEqual(decoded["employer_id"], DEMO_EMPLOYER_ID)
        self.assertTrue(revoke_local_session_token(token))
        self.assertIsNone(verify_local_session_token(token))

        second_token = sign_local_session_token(
            {"employer_id": "emp-del-check", "email": "del@acme.dev", "role": "owner"}
        )
        self.assertIsNotNone(verify_local_session_token(second_token))
        mark_employer_deleted("emp-del-check")
        self.assertIsNone(verify_local_session_token(second_token))
        clear_deleted_employer_marker("emp-del-check")

    def test_pdf_and_docx_resume_extraction(self) -> None:
        with self.assertRaises(ResumeValidationError):
            extract_resume_document("resume.txt", "text/plain", b"hello")

        with self.assertRaises(ResumeValidationError):
            extract_resume_document("scan.pdf", "application/pdf", b"%PDF-1.4\n%%EOF")

        pdf_bytes = (
            b"%PDF-1.4\nstream\nBT (Nadia Rahman Python FastAPI PostgreSQL pgvector Docker 6 years experience) Tj ET\nendstream\n%%EOF"
        )
        extracted_pdf = extract_resume_document("nadia.pdf", "application/pdf", pdf_bytes)
        self.assertEqual(extracted_pdf.file_ext, "pdf")
        self.assertIn("FastAPI", extracted_pdf.raw_text)

        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as zf:
            zf.writestr(
                "word/document.xml",
                '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Tariq Hasan Senior Distributed Systems Engineer Python FastAPI PostgreSQL</w:t></w:r></w:p></w:body></w:document>',
            )
        extracted_docx = extract_resume_document(
            "tariq.docx",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            buf.getvalue(),
        )
        self.assertEqual(extracted_docx.file_ext, "docx")
        self.assertIn("Distributed Systems", extracted_docx.raw_text)

    def test_python_sandbox_real_execution_and_ast_safety(self) -> None:
        # The runner applies a hard CPU limit to its process. Keep that limit
        # on the worker, as in production, without constraining the test suite.
        code = "def add_tx(a: int, b: int) -> int:\n    return a + b\nprint(add_tx(19, 23))"
        runner = subprocess.run(
            [sys.executable, "-I", str(BACKEND_ROOT / "app/services/sandbox_runner.py")],
            input=json.dumps({"code": code}),
            text=True,
            capture_output=True,
            timeout=5,
            check=True,
        )
        runner_res = json.loads(runner.stdout)
        self.assertTrue(runner_res["syntax_valid"])
        self.assertEqual(runner_res["exit_code"], 0)
        self.assertEqual(runner_res["stdout"], "42")
        self.assertEqual(runner_res["defined_symbols"], ["add_tx"])

        proc_res = execute_candidate_code(
            "python",
            "def idempotency_key(req: str) -> str:\n    return f'tx:{req}'\nclass Policy:\n    pass\nprint(idempotency_key('p1'))",
        )
        self.assertEqual(proc_res["execution_mode"], "python3_sandbox")
        self.assertEqual(proc_res["stdout"], "tx:p1")
        self.assertEqual(proc_res["defined_symbols"], ["idempotency_key", "Policy"])

        blocked = execute_candidate_code("python", "import os\nprint(os.listdir('.'))")
        self.assertEqual(blocked["execution_mode"], "sandbox_policy_blocked")
        self.assertEqual(blocked["exit_code"], 1)

        with self.assertRaises(SandboxValidationError):
            execute_candidate_code("python", "   ")

    def test_rate_limiter_and_demo_seed(self) -> None:
        ip = extract_client_ip({"x-forwarded-for": "198.51.100.1, 10.0.0.1"})
        self.assertEqual(ip, "198.51.100.1")
        self.assertTrue(check_sliding_window_rate_limit("k", 2, 60.0, now=100.0).allowed)
        self.assertTrue(check_sliding_window_rate_limit("k", 2, 60.0, now=101.0).allowed)
        blocked = check_sliding_window_rate_limit("k", 2, 60.0, now=102.0)
        self.assertFalse(blocked.allowed)
        self.assertGreaterEqual(blocked.retry_after_seconds, 1)

        summary = seed_workspace()
        self.assertEqual(summary["jobs"], 3)
        self.assertEqual(summary["applications"], 14)


if __name__ == "__main__":
    unittest.main()
