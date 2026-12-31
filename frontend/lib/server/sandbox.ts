import { Sandbox } from "@e2b/code-interpreter";
import { production } from "./production";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { CodeExecutionResult } from "@/lib/types";

const MAX_CODE_CHARS = 8000;
const PYTHON_SANDBOX_TIMEOUT_MS = 2500;

export class SandboxValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function resolvePythonRunnerPath(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "backend/app/services/sandbox_runner.py"),
    path.resolve(process.cwd(), "../backend/app/services/sandbox_runner.py"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function runLocalPythonSandbox(
  runnerPath: string,
  code: string
): Promise<CodeExecutionResult | null> {
  return new Promise((resolve) => {
    const childEnv: NodeJS.ProcessEnv = {
      PATH: process.env.PATH || "/usr/bin:/bin",
      NODE_ENV: process.env.NODE_ENV || "production",
    };
    const child = spawn("python3", [runnerPath], {
      env: childEnv,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGKILL");
      resolve({
        language: "python",
        execution_mode: "python3_sandbox",
        syntax_valid: true,
        stdout: "",
        stderr: "Execution timed out after 2.5s limit.",
        exit_code: 124,
        defined_symbols: [],
      });
    }, PYTHON_SANDBOX_TIMEOUT_MS);

    child.stdout.on("data", (chunk: Buffer) => {
      if (stdout.length < 16000) stdout += chunk.toString("utf-8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      if (stderr.length < 8000) stderr += chunk.toString("utf-8");
    });

    child.on("error", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(null);
    });

    child.on("close", (exitCode: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        const parsed = JSON.parse(stdout) as Partial<CodeExecutionResult>;
        resolve({
          language: "python",
          execution_mode: String(parsed.execution_mode || "python3_sandbox"),
          syntax_valid: Boolean(parsed.syntax_valid),
          stdout: String(parsed.stdout || ""),
          stderr: String(parsed.stderr || ""),
          exit_code: Number(parsed.exit_code ?? exitCode ?? 0),
          defined_symbols: Array.isArray(parsed.defined_symbols)
            ? parsed.defined_symbols.map((s) => String(s))
            : [],
        });
      } catch {
        resolve(null);
      }
    });

    child.stdin.write(JSON.stringify({ code }));
    child.stdin.end();
  });
}

function checkDelimiters(code: string, lang: "python" | "typescript"): string | null {
  const stack: Array<{ ch: string; line: number }> = [];
  const pairs: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
  const closing: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inTripleSingle = false;
  let inTripleDouble = false;
  let inLineComment = false;
  let inBlockComment = false;
  let line = 1;

  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    const next = i + 1 < code.length ? code[i + 1] : "";
    const prev = i > 0 ? code[i - 1] : "";

    if (ch === "\n") {
      line += 1;
      inSingle = false;
      inDouble = false;
      inLineComment = false;
      continue;
    }

    if (inLineComment) {
      continue;
    }

    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }

    if (inTripleSingle) {
      if (code.startsWith("'''", i) && prev !== "\\") {
        inTripleSingle = false;
        i += 2;
      }
      continue;
    }

    if (inTripleDouble) {
      if (code.startsWith('"""', i) && prev !== "\\") {
        inTripleDouble = false;
        i += 2;
      }
      continue;
    }

    if (inTemplate) {
      if (ch === "`" && prev !== "\\") {
        inTemplate = false;
      }
      continue;
    }

    if (inSingle) {
      if (ch === "'" && prev !== "\\") {
        inSingle = false;
      }
      continue;
    }

    if (inDouble) {
      if (ch === '"' && prev !== "\\") {
        inDouble = false;
      }
      continue;
    }

    if (lang === "python") {
      if (ch === "#") {
        inLineComment = true;
        continue;
      }
      if (code.startsWith('"""', i)) {
        inTripleDouble = true;
        i += 2;
        continue;
      }
      if (code.startsWith("'''", i)) {
        inTripleSingle = true;
        i += 2;
        continue;
      }
    } else {
      if (ch === "/" && next === "/") {
        inLineComment = true;
        i += 1;
        continue;
      }
      if (ch === "/" && next === "*") {
        inBlockComment = true;
        i += 1;
        continue;
      }
      if (ch === "`") {
        inTemplate = true;
        continue;
      }
    }

    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }

    if (pairs[ch]) {
      stack.push({ ch, line });
    } else if (closing[ch]) {
      const top = stack.pop();
      if (!top || top.ch !== closing[ch]) {
        return `SyntaxError at line ${line}: unmatched '${ch}'`;
      }
    }
  }
  if (stack.length > 0) {
    const unclosed = stack[stack.length - 1];
    return `SyntaxError at line ${unclosed.line}: unclosed '${unclosed.ch}'`;
  }
  return null;
}

function analyzePythonSyntax(code: string): {
  valid: boolean;
  message: string;
  symbols: string[];
} {
  const delimErr = checkDelimiters(code, "python");
  if (delimErr) {
    return { valid: false, message: delimErr, symbols: [] };
  }

  const lines = code.split(/\r?\n/);
  let inDocstring: '"""' | "'''" | null = null;
  for (let idx = 0; idx < lines.length; idx += 1) {
    const trimmed = lines[idx].trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    if (inDocstring) {
      if (trimmed.includes(inDocstring)) {
        inDocstring = null;
      }
      continue;
    }

    if (trimmed.startsWith('"""')) {
      const rest = trimmed.slice(3);
      if (!rest.includes('"""')) {
        inDocstring = '"""';
      }
      continue;
    }
    if (trimmed.startsWith("'''")) {
      const rest = trimmed.slice(3);
      if (!rest.includes("'''")) {
        inDocstring = "'''";
      }
      continue;
    }

    if (
      /^(def|async\s+def|class|if|elif|else|for|while|try|except|finally|with)\b/.test(
        trimmed
      ) &&
      !trimmed.endsWith(":") &&
      !trimmed.endsWith("\\") &&
      !trimmed.includes("(")
    ) {
      return {
        valid: false,
        message: `SyntaxError at line ${idx + 1}: expected ':'`,
        symbols: [],
      };
    }
  }

  const symbols: string[] = [];
  const symRegex = /^\s*(?:async\s+def|def|class)\s+([A-Za-z_][A-Za-z0-9_]*)/gm;
  let m: RegExpExecArray | null;
  while ((m = symRegex.exec(code)) !== null) {
    if (!symbols.includes(m[1])) symbols.push(m[1]);
  }
  return {
    valid: true,
    message: "Syntax check passed cleanly.",
    symbols: symbols.slice(0, 10),
  };
}

function analyzeTypeScriptSyntax(code: string): {
  valid: boolean;
  message: string;
  symbols: string[];
} {
  const delimErr = checkDelimiters(code, "typescript");
  if (delimErr) {
    return { valid: false, message: delimErr, symbols: [] };
  }
  const symbols: string[] = [];
  const symRegex =
    /(?:export\s+)?(?:async\s+)?(?:function|class|interface|type|const)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g;
  let m: RegExpExecArray | null;
  while ((m = symRegex.exec(code)) !== null) {
    if (!symbols.includes(m[1])) symbols.push(m[1]);
  }
  return {
    valid: true,
    message: "Syntax check passed cleanly.",
    symbols: symbols.slice(0, 10),
  };
}

export async function executeCandidateCode(
  language: string,
  code: string
): Promise<CodeExecutionResult> {
  const cleaned = code.trim();
  if (!cleaned) {
    throw new SandboxValidationError(
      "Code editor is empty. Enter your solution before running."
    );
  }
  if (cleaned.length > MAX_CODE_CHARS) {
    throw new SandboxValidationError(
      "Submitted code exceeds 8000 character limit."
    );
  }

  const lang = language.toLowerCase().trim();
  if (lang !== "python" && lang !== "typescript") {
    throw new SandboxValidationError(
      "Sandbox supports 'python' or 'typescript'."
    );
  }

  const isProduction =
    production() || process.env.NODE_ENV === "production";
  const e2bKey = process.env.E2B_API_KEY?.trim() || "";
  if (e2bKey && lang === "python") {
    const preCheck = analyzePythonSyntax(cleaned);
    if (!preCheck.valid) {
      return {
        language: lang,
        execution_mode: "syntax_error",
        syntax_valid: false,
        stdout: "",
        stderr: preCheck.message,
        exit_code: 1,
        defined_symbols: [],
      };
    }
    try {
      const sandbox = await Sandbox.create({
        apiKey: e2bKey, allowInternetAccess: false, timeoutMs: 30000, requestTimeoutMs: 10000,
      });
      try {
        const execution = await sandbox.runCode(cleaned, { language: "python", timeoutMs: 10000 });
        const error = execution.error;
        const stderr = execution.logs.stderr.join("\n");
        return {
          language: lang, execution_mode: "e2b_cloud", syntax_valid: true,
          stdout: execution.logs.stdout.join("\n").slice(0, 4000),
          stderr: (error ? stderr + "\n" + error.name + ": " + error.value : stderr).trim().slice(0, 2000),
          exit_code: error ? 1 : 0, defined_symbols: preCheck.symbols,
        };
      } finally {
        await sandbox.kill({ requestTimeoutMs: 4000 }).catch(() => console.warn("E2B cleanup failed"));
      }
    } catch {
      return {
        language: lang,
        execution_mode: "disabled_in_production",
        syntax_valid: preCheck.valid,
        stdout: "",
        stderr:
          "Isolated cloud sandbox is temporarily unavailable. Your code is preserved and syntax-checked, and will not run on the host server.",
        exit_code: 0,
        defined_symbols: preCheck.symbols,
      };
    }
  }

  if (lang === "python") {
    if (isProduction) {
      const preCheck = analyzePythonSyntax(cleaned);
      return {
        language: lang,
        execution_mode: "syntax_verified",
        syntax_valid: preCheck.valid,
        stdout: preCheck.valid
          ? `Syntax verified (${cleaned.split(/\r?\n/).length} lines). Live execution requires an isolated E2B sandbox in production.`
          : "",
        stderr: preCheck.valid ? "" : preCheck.message,
        exit_code: preCheck.valid ? 0 : 1,
        defined_symbols: preCheck.symbols,
      };
    }
    const runnerPath = resolvePythonRunnerPath();
    if (runnerPath) {
      const pyResult = await runLocalPythonSandbox(runnerPath, cleaned);
      if (pyResult) {
        return pyResult;
      }
    }
  }

  const check =
    lang === "python"
      ? analyzePythonSyntax(cleaned)
      : analyzeTypeScriptSyntax(cleaned);

  if (!check.valid) {
    return {
      language: lang,
      execution_mode: "syntax_error",
      syntax_valid: false,
      stdout: "",
      stderr: check.message,
      exit_code: 1,
      defined_symbols: [],
    };
  }

  const lineCount = cleaned.split(/\r?\n/).length;
  const symbolText =
    check.symbols.length > 0 ? check.symbols.join(", ") : "top-level script";
  return {
    language: lang,
    execution_mode: "syntax_verified",
    syntax_valid: true,
    stdout: `Syntax verified (${lineCount} lines, symbols: ${symbolText}).`,
    stderr: "",
    exit_code: 0,
    defined_symbols: check.symbols,
  };
}
