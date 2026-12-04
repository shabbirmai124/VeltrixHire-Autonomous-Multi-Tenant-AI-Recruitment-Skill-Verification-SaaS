from __future__ import annotations

import ast
import builtins
import contextlib
import importlib
import io
import json
import sys
import traceback
from typing import Any

MAX_CODE_CHARS = 8000
ALLOWED_IMPORTS = {
    "collections",
    "dataclasses",
    "datetime",
    "decimal",
    "functools",
    "hashlib",
    "heapq",
    "itertools",
    "json",
    "math",
    "random",
    "re",
    "statistics",
    "string",
    "time",
    "typing",
    "uuid",
}
FORBIDDEN_CALLS = {
    "__import__",
    "breakpoint",
    "compile",
    "delattr",
    "dir",
    "eval",
    "exec",
    "exit",
    "getattr",
    "globals",
    "help",
    "input",
    "locals",
    "memoryview",
    "open",
    "quit",
    "setattr",
    "vars",
}


class SandboxSafetyError(Exception):
    pass


def _validate_ast(tree: ast.AST) -> list[str]:
    found_symbols: list[tuple[int, int, str]] = []
    seen_names: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            if node.name not in seen_names:
                seen_names.add(node.name)
                found_symbols.append((node.lineno, node.col_offset, node.name))
        elif isinstance(node, ast.Import):
            for alias in node.names:
                root_mod = alias.name.split(".")[0]
                if root_mod not in ALLOWED_IMPORTS:
                    raise SandboxSafetyError(
                        f"Blocked import '{alias.name}'. Standard algorithmic modules only (math, json, re, collections, itertools, typing, hashlib, datetime)."
                    )
        elif isinstance(node, ast.ImportFrom):
            root_mod = (node.module or "").split(".")[0]
            if root_mod not in ALLOWED_IMPORTS:
                raise SandboxSafetyError(
                    f"Blocked import from '{node.module}'. Standard algorithmic modules only."
                )
        elif isinstance(node, ast.Attribute):
            if node.attr.startswith("__") and node.attr.endswith("__"):
                raise SandboxSafetyError(
                    f"Blocked restricted dunder attribute '{node.attr}'."
                )
        elif isinstance(node, ast.Name):
            if node.id.startswith("__") and node.id.endswith("__") and node.id != "__name__":
                raise SandboxSafetyError(
                    f"Blocked restricted dunder identifier '{node.id}'."
                )
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in FORBIDDEN_CALLS:
                raise SandboxSafetyError(
                    f"Blocked restricted builtin call '{node.func.id}()'."
                )
    found_symbols.sort(key=lambda item: (item[0], item[1]))
    return [name for _, _, name in found_symbols[:10]]


def _safe_import(
    name: str,
    globals_dict: dict[str, Any] | None = None,
    locals_dict: dict[str, Any] | None = None,
    fromlist: tuple[str, ...] = (),
    level: int = 0,
) -> Any:
    root_mod = name.split(".")[0]
    if level != 0 or root_mod not in ALLOWED_IMPORTS:
        raise ImportError(f"Module '{name}' is not permitted inside the sandbox.")
    return importlib.import_module(name)


def _build_safe_builtins() -> dict[str, Any]:
    safe_names = [
        "abs",
        "all",
        "any",
        "ascii",
        "bin",
        "bool",
        "bytearray",
        "bytes",
        "callable",
        "chr",
        "complex",
        "dict",
        "divmod",
        "enumerate",
        "filter",
        "float",
        "format",
        "frozenset",
        "hash",
        "hex",
        "int",
        "isinstance",
        "issubclass",
        "iter",
        "len",
        "list",
        "map",
        "max",
        "min",
        "next",
        "object",
        "oct",
        "ord",
        "pow",
        "print",
        "property",
        "range",
        "repr",
        "reversed",
        "round",
        "set",
        "slice",
        "sorted",
        "staticmethod",
        "str",
        "sum",
        "super",
        "tuple",
        "type",
        "zip",
        "Exception",
        "ValueError",
        "TypeError",
        "KeyError",
        "IndexError",
        "RuntimeError",
        "ZeroDivisionError",
        "AssertionError",
    ]
    allowed: dict[str, Any] = {
        name: getattr(builtins, name)
        for name in safe_names
        if hasattr(builtins, name)
    }
    allowed["__import__"] = _safe_import
    allowed["__build_class__"] = builtins.__build_class__
    return allowed


def _apply_resource_limits() -> None:
    try:
        import resource

        resource.setrlimit(resource.RLIMIT_CPU, (2, 2))
    except Exception:
        pass


def execute_python_isolated(code: str) -> dict[str, Any]:
    cleaned = code.strip()
    if not cleaned:
        return {
            "execution_mode": "validation_error",
            "syntax_valid": False,
            "stdout": "",
            "stderr": "Code editor is empty. Enter your solution before running.",
            "exit_code": 1,
            "defined_symbols": [],
        }
    if len(cleaned) > MAX_CODE_CHARS:
        return {
            "execution_mode": "validation_error",
            "syntax_valid": False,
            "stdout": "",
            "stderr": "Submitted code exceeds 8000 character limit.",
            "exit_code": 1,
            "defined_symbols": [],
        }

    try:
        tree = ast.parse(cleaned, filename="<candidate_solution>", mode="exec")
    except SyntaxError as exc:
        line_no = exc.lineno or 1
        return {
            "execution_mode": "syntax_error",
            "syntax_valid": False,
            "stdout": "",
            "stderr": f"SyntaxError at line {line_no}: {exc.msg}",
            "exit_code": 1,
            "defined_symbols": [],
        }

    try:
        defined_symbols = _validate_ast(tree)
    except SandboxSafetyError as exc:
        return {
            "execution_mode": "sandbox_policy_blocked",
            "syntax_valid": True,
            "stdout": "",
            "stderr": str(exc),
            "exit_code": 1,
            "defined_symbols": [],
        }

    _apply_resource_limits()
    stdout_buf = io.StringIO()
    stderr_buf = io.StringIO()
    safe_globals: dict[str, Any] = {
        "__builtins__": _build_safe_builtins(),
        "__name__": "__main__",
    }

    try:
        compiled = compile(tree, "<candidate_solution>", "exec")
        with contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(stderr_buf):
            exec(compiled, safe_globals, safe_globals)
    except Exception as exc:
        tb_lines = traceback.format_exception_only(type(exc), exc)
        err_msg = "".join(tb_lines).strip()
        combined_err = "\n".join(part for part in [stderr_buf.getvalue().strip(), err_msg] if part)
        return {
            "execution_mode": "python3_sandbox",
            "syntax_valid": True,
            "stdout": stdout_buf.getvalue().strip(),
            "stderr": combined_err,
            "exit_code": 1,
            "defined_symbols": defined_symbols,
        }

    stdout_text = stdout_buf.getvalue().strip()
    if not stdout_text:
        sym_str = ", ".join(defined_symbols) if defined_symbols else "top-level script"
        stdout_text = f"Executed cleanly in Python {sys.version_info.major}.{sys.version_info.minor} sandbox (defined: {sym_str}; add print(...) to inspect output)."

    return {
        "execution_mode": "python3_sandbox",
        "syntax_valid": True,
        "stdout": stdout_text[:4000],
        "stderr": stderr_buf.getvalue().strip()[:2000],
        "exit_code": 0,
        "defined_symbols": defined_symbols,
    }


def main() -> None:
    raw = sys.stdin.read()
    try:
        payload = json.loads(raw) if raw.strip() else {}
        code = str(payload.get("code", ""))
    except Exception:
        code = raw
    result = execute_python_isolated(code)
    sys.stdout.write(json.dumps(result))


if __name__ == "__main__":
    main()
