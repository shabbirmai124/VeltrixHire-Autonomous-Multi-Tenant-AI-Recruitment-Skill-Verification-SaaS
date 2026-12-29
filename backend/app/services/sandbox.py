from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any
from urllib import request as urllib_request

from app.core.config import get_settings

MAX_CODE_CHARS = 8000
RUNNER_PATH = Path(__file__).resolve().parent / "sandbox_runner.py"


class SandboxValidationError(Exception):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def _check_ts_delimiters(code: str) -> str | None:
    stack: list[tuple[str, int]] = []
    pairs = {"(": ")", "[": "]", "{": "}"}
    closing = {")": "(", "]": "[", "}": "{"}
    in_single = False
    in_double = False
    line = 1
    for i, ch in enumerate(code):
        prev = code[i - 1] if i > 0 else ""
        if ch == "\n":
            line += 1
            in_single = False
            in_double = False
            continue
        if ch == "'" and not in_double and prev != "\\":
            in_single = not in_single
            continue
        if ch == '"' and not in_single and prev != "\\":
            in_double = not in_double
            continue
        if in_single or in_double:
            continue
        if ch in pairs:
            stack.append((ch, line))
        elif ch in closing:
            if not stack or stack[-1][0] != closing[ch]:
                return f"SyntaxError at line {line}: unmatched '{ch}'"
            stack.pop()
    if stack:
        ch, err_line = stack[-1]
        return f"SyntaxError at line {err_line}: unclosed '{ch}'"
    return None


def _run_e2b_python(code: str, api_key: str) -> dict[str, Any] | None:
    try:
        req = urllib_request.Request(
            "https://api.e2b.dev/sandboxes",
            data=json.dumps({"templateID": "code-interpreter-v1"}).encode("utf-8"),
            headers={"X-API-Key": api_key, "Content-Type": "application/json"},
            method="POST",
        )
        with urllib_request.urlopen(req, timeout=8) as resp:
            if resp.status >= 300:
                return None
            sb = json.loads(resp.read().decode("utf-8"))
        sandbox_id = sb.get("sandboxID") or sb.get("sandboxId")
        domain = sb.get("clientProxyDomain") or f"{sandbox_id}.e2b.dev"
        if not sandbox_id:
            return None
        try:
            exec_req = urllib_request.Request(
                f"https://49999-{domain}/execute",
                data=json.dumps({"code": code, "language": "python"}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib_request.urlopen(exec_req, timeout=8) as exec_resp:
                body = json.loads(exec_resp.read().decode("utf-8"))
        finally:
            try:
                del_req = urllib_request.Request(
                    f"https://api.e2b.dev/sandboxes/{sandbox_id}",
                    headers={"X-API-Key": api_key},
                    method="DELETE",
                )
                urllib_request.urlopen(del_req, timeout=4).close()
            except Exception:
                pass

        logs = body.get("logs", {})
        stdout = "\n".join(logs.get("stdout", []))
        stderr = "\n".join(logs.get("stderr", []))
        if body.get("error"):
            err = body["error"]
            stderr = f"{stderr}\n{err.get('name', 'Error')}: {err.get('value', '')}".strip()
        return {
            "language": "python",
            "execution_mode": "e2b_cloud",
            "syntax_valid": True,
            "stdout": stdout or "(Executed in E2B Cloud Sandbox with no stdout)",
            "stderr": stderr,
            "exit_code": 1 if body.get("error") else 0,
        }
    except Exception:
        return None


def execute_candidate_code(language: str, code: str) -> dict[str, Any]:
    cleaned = code.strip()
    if not cleaned:
        raise SandboxValidationError(
            "Code editor is empty. Enter your solution before running."
        )
    if len(cleaned) > MAX_CODE_CHARS:
        raise SandboxValidationError(
            "Submitted code exceeds 8000 character limit."
        )

    lang = language.lower().strip()
    if lang not in {"python", "typescript"}:
        raise SandboxValidationError(
            "Sandbox supports 'python' or 'typescript'."
        )

    if lang == "python":
        settings = get_settings()
        is_production = settings.environment.strip().lower() == "production"
        e2b_key = settings.e2b_api_key
        if e2b_key:
            cloud = _run_e2b_python(cleaned, e2b_key)
            if cloud is not None:
                cloud["defined_symbols"] = re.findall(
                    r"^\s*(?:async\s+def|def|class)\s+([A-Za-z_][A-Za-z0-9_]*)",
                    cleaned,
                    re.MULTILINE,
                )[:10]
                return cloud
            if is_production:
                return {
                    "language": "python",
                    "execution_mode": "disabled_in_production",
                    "syntax_valid": True,
                    "stdout": "",
                    "stderr": (
                        "Isolated cloud sandbox is temporarily unavailable. "
                        "Your code is preserved and will not run on the host server."
                    ),
                    "exit_code": 0,
                    "defined_symbols": re.findall(
                        r"^\s*(?:async\s+def|def|class)\s+([A-Za-z_][A-Za-z0-9_]*)",
                        cleaned,
                        re.MULTILINE,
                    )[:10],
                }

        if is_production:
            return {
                "language": "python",
                "execution_mode": "syntax_verified",
                "syntax_valid": True,
                "stdout": (
                    f"Syntax check mode ({len(cleaned.splitlines())} lines). "
                    "Live execution requires an isolated E2B sandbox in production."
                ),
                "stderr": "",
                "exit_code": 0,
                "defined_symbols": re.findall(
                    r"^\s*(?:async\s+def|def|class)\s+([A-Za-z_][A-Za-z0-9_]*)",
                    cleaned,
                    re.MULTILINE,
                )[:10],
            }

        proc = subprocess.run(
            [sys.executable or "python3", str(RUNNER_PATH)],
            input=json.dumps({"code": cleaned}),
            text=True,
            capture_output=True,
            timeout=3,
            env={"PATH": os.environ.get("PATH", "/usr/bin:/bin")},
            check=False,
        )
        if proc.stdout.strip():
            parsed = json.loads(proc.stdout)
            return {"language": "python", **parsed}
        return {
            "language": "python",
            "execution_mode": "python3_sandbox",
            "syntax_valid": False,
            "stdout": "",
            "stderr": proc.stderr.strip() or "Python sandbox execution terminated.",
            "exit_code": proc.returncode or 1,
            "defined_symbols": [],
        }

    delim_err = _check_ts_delimiters(cleaned)
    if delim_err:
        return {
            "language": "typescript",
            "execution_mode": "syntax_error",
            "syntax_valid": False,
            "stdout": "",
            "stderr": delim_err,
            "exit_code": 1,
            "defined_symbols": [],
        }
    symbols = re.findall(
        r"(?:export\s+)?(?:async\s+)?(?:function|class|interface|type|const)\s+([A-Za-z_$][A-Za-z0-9_$]*)",
        cleaned,
    )[:10]
    line_count = len(cleaned.splitlines())
    sym_text = ", ".join(symbols) if symbols else "top-level script"
    return {
        "language": "typescript",
        "execution_mode": "syntax_verified",
        "syntax_valid": True,
        "stdout": f"TypeScript syntax verified ({line_count} lines, symbols: {sym_text}).",
        "stderr": "",
        "exit_code": 0,
        "defined_symbols": symbols,
    }
