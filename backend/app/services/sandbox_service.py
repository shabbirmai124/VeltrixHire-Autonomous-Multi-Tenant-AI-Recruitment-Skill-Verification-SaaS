from __future__ import annotations

import ast
import re
import httpx

from app.core.config import get_settings
from app.schemas.assessment_schema import CodeExecutionResponse

MAX_CODE_CHARS = 8000


class SandboxValidationError(Exception):
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


def _check_delimiters(code: str) -> str | None:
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
        ch, ln = stack[-1]
        return f"SyntaxError at line {ln}: unclosed '{ch}'"
    return None


def _analyze_python(code: str) -> tuple[bool, str, list[str]]:
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return False, f"SyntaxError at line {exc.lineno or 1}: {exc.msg}", []

    symbols: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            if node.name not in symbols:
                symbols.append(node.name)
    return True, "Syntax check passed cleanly.", symbols[:10]


def _analyze_typescript(code: str) -> tuple[bool, str, list[str]]:
    err = _check_delimiters(code)
    if err:
        return False, err, []
    symbols = re.findall(
        r"(?:export\s+)?(?:async\s+)?(?:function|class|interface|type|const)\s+([A-Za-z_$][A-Za-z0-9_$]*)",
        code,
    )
    deduped = list(dict.fromkeys(symbols))[:10]
    return True, "Syntax check passed cleanly.", deduped


def execute_candidate_code(language: str, code: str) -> CodeExecutionResponse:
    cleaned = code.strip()
    if not cleaned:
        raise SandboxValidationError("Code editor is empty. Enter your solution before running.")
    if len(cleaned) > MAX_CODE_CHARS:
        raise SandboxValidationError("Submitted code exceeds 8000 character limit.")

    lang = language.lower().strip()
    if lang not in {"python", "typescript"}:
        raise SandboxValidationError("Sandbox supports 'python' or 'typescript'.")

    if lang == "python":
        valid, msg, symbols = _analyze_python(cleaned)
    else:
        valid, msg, symbols = _analyze_typescript(cleaned)

    if not valid:
        return CodeExecutionResponse(
            language=lang,
            execution_mode="syntax_error",
            syntax_valid=False,
            stdout="",
            stderr=msg,
            exit_code=1,
            defined_symbols=[],
        )

    settings = get_settings()
    e2b_key = settings.e2b_api_key.strip()
    if e2b_key and lang == "python":
        try:
            with httpx.Client(timeout=15.0) as client:
                create_res = client.post(
                    "https://api.e2b.dev/sandboxes",
                    headers={"X-API-Key": e2b_key, "Content-Type": "application/json"},
                    json={"templateID": "code-interpreter-v1"},
                )
                if create_res.is_success:
                    sb = create_res.json()
                    sandbox_id = sb.get("sandboxID") or sb.get("sandboxId")
                    domain = sb.get("clientProxyDomain") or f"{sandbox_id}.e2b.dev"
                    if sandbox_id:
                        try:
                            exec_res = client.post(
                                f"https://49999-{domain}/execute",
                                json={"code": cleaned, "language": "python"},
                            )
                        finally:
                            client.delete(
                                f"https://api.e2b.dev/sandboxes/{sandbox_id}",
                                headers={"X-API-Key": e2b_key},
                            )
                        if exec_res.is_success:
                            body = exec_res.json()
                            logs = body.get("logs") or {}
                            stdout = "\n".join(logs.get("stdout") or [])
                            stderr = "\n".join(logs.get("stderr") or [])
                            err_obj = body.get("error")
                            if err_obj:
                                stderr = (
                                    f"{stderr}\n{err_obj.get('name', 'Error')}: {err_obj.get('value', '')}"
                                ).strip()
                            return CodeExecutionResponse(
                                language=lang,
                                execution_mode="e2b_cloud",
                                syntax_valid=True,
                                stdout=stdout or "(Executed in E2B Cloud Sandbox with no stdout)",
                                stderr=stderr,
                                exit_code=1 if err_obj else 0,
                                defined_symbols=symbols,
                            )
        except Exception:
            pass

    line_count = len(cleaned.splitlines())
    symbol_text = ", ".join(symbols) if symbols else "top-level script"
    return CodeExecutionResponse(
        language=lang,
        execution_mode="syntax_verified",
        syntax_valid=True,
        stdout=(
            f"Syntax verified ({line_count} lines, symbols: {symbol_text}). "
            "Set E2B_API_KEY to execute untrusted candidate code inside an isolated E2B microVM."
        ),
        stderr="",
        exit_code=0,
        defined_symbols=symbols,
    )
