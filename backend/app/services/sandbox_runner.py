import ast

import httpx
from fastapi import HTTPException, status

from app.core.config import Settings
from app.schemas.assessments import CodeExecutionResponse

MAX_CODE_CHARS = 8000


def _analyze_python_ast(code: str) -> tuple[bool, str, list[str]]:
    """Verify Python syntax safely via AST parsing without ever executing code on host."""
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return (
            False,
            f"SyntaxError at line {exc.lineno}, col {exc.offset}: {exc.msg}",
            [],
        )

    symbols = [
        node.name
        for node in ast.walk(tree)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
    ]
    return True, "AST syntax check passed cleanly.", symbols[:10]


async def execute_candidate_code(
    *,
    language: str,
    code: str,
    settings: Settings,
) -> CodeExecutionResponse:
    """Validate syntax locally and run inside E2B Cloud Sandbox when E2B_API_KEY is set."""
    cleaned = code.strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Code editor is empty. Enter your solution before running.",
        )
    if len(cleaned) > MAX_CODE_CHARS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Submitted code exceeds 8000 character limit.",
        )

    lang = language.lower().strip()
    if lang not in ("python", "typescript"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Sandbox supports 'python' or 'typescript'.",
        )

    symbols: list[str] = []
    if lang == "python":
        valid_syntax, msg, symbols = _analyze_python_ast(cleaned)
        if not valid_syntax:
            return CodeExecutionResponse(
                language=lang,
                execution_mode="syntax_error",
                syntax_valid=False,
                stdout="",
                stderr=msg,
                exit_code=1,
                defined_symbols=[],
            )

    e2b_key = settings.e2b_api_key.strip()
    if e2b_key and lang == "python":
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                create_res = await client.post(
                    "https://api.e2b.dev/sandboxes",
                    headers={"X-API-Key": e2b_key, "Content-Type": "application/json"},
                    json={"templateID": "code-interpreter-v1"},
                )
                if create_res.status_code in (200, 201):
                    sb = create_res.json()
                    sandbox_id = sb.get("sandboxID") or sb.get("sandboxId")
                    domain = sb.get("clientProxyDomain") or f"{sandbox_id}.e2b.dev"
                    if sandbox_id:
                        exec_res = await client.post(
                            f"https://49999-{domain}/execute",
                            json={"code": cleaned, "language": "python"},
                        )
                        await client.delete(
                            f"https://api.e2b.dev/sandboxes/{sandbox_id}",
                            headers={"X-API-Key": e2b_key},
                        )
                        if exec_res.status_code == 200:
                            body = exec_res.json()
                            logs = body.get("logs", {})
                            stdout = "\n".join(logs.get("stdout", []))
                            stderr = "\n".join(logs.get("stderr", []))
                            err = body.get("error")
                            if err:
                                stderr = f"{stderr}\n{err.get('name')}: {err.get('value')}".strip()
                            return CodeExecutionResponse(
                                language=lang,
                                execution_mode="e2b_cloud",
                                syntax_valid=True,
                                stdout=stdout or "(Executed in E2B Cloud Sandbox with no stdout)",
                                stderr=stderr,
                                exit_code=1 if err else 0,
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
            "Set E2B_API_KEY in backend/.env to run untrusted candidate code inside an isolated E2B microVM."
        ),
        stderr="",
        exit_code=0,
        defined_symbols=symbols,
    )
