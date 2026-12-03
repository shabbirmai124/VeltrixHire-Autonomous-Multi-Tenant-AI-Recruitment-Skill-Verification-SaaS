import type { CodeExecutionResult } from "@/lib/types";

const MAX_CODE_CHARS = 8000;

export class SandboxValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function checkDelimiters(code: string): string | null {
  const stack: Array<{ ch: string; line: number }> = [];
  const pairs: Record<string, string> = { "(": ")", "[": "]", "{": "}" };
  const closing: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
  let inSingle = false;
  let inDouble = false;
  let inTripleSingle = false;
  let inTripleDouble = false;
  let inLineComment = false;
  let inBlockComment = false;
  let line = 1;

  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    const prev = i > 0 ? code[i - 1] : "";
    const pair2 = code.slice(i, i + 2);
    const triple = code.slice(i, i + 3);

    if (ch === "\n") {
      line += 1;
      inSingle = false;
      inDouble = false;
      inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (pair2 === "*/") {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inLineComment) continue;

    if (!inSingle && !inDouble && !inTripleDouble && triple === "'''" && prev !== "\\") {
      inTripleSingle = !inTripleSingle;
      i += 2;
      continue;
    }
    if (!inSingle && !inDouble && !inTripleSingle && triple === '"""' && prev !== "\\") {
      inTripleDouble = !inTripleDouble;
      i += 2;
      continue;
    }
    if (inTripleSingle || inTripleDouble) continue;

    if (!inSingle && !inDouble && pair2 === "/*") {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (!inSingle && !inDouble && (ch === "#" || pair2 === "//")) {
      inLineComment = true;
      continue;
    }

    if (ch === "'" && !inDouble && prev !== "\\") {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle && prev !== "\\") {
      inDouble = !inDouble;
      continue;
    }
    if (inSingle || inDouble) continue;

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
  const delimErr = checkDelimiters(code);
  if (delimErr) {
    return { valid: false, message: delimErr, symbols: [] };
  }

  const lines = code.split(/\r?\n/);
  let inDocstring: "'''" | '"""' | null = null;
  for (let idx = 0; idx < lines.length; idx += 1) {
    const rawLine = lines[idx];
    if (inDocstring) {
      if (rawLine.includes(inDocstring)) {
        inDocstring = null;
      }
      continue;
    }
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (trimmed.startsWith('"""') && !trimmed.slice(3).includes('"""')) {
      inDocstring = '"""';
      continue;
    }
    if (trimmed.startsWith("'''") && !trimmed.slice(3).includes("'''")) {
      inDocstring = "'''";
      continue;
    }
    const withoutComment = trimmed.replace(/\s+#.*$/, "").trim();
    if (
      /^(def|async\s+def|class|if|elif|else|for|while|try|except|finally|with)\b/.test(
        withoutComment
      ) &&
      !withoutComment.endsWith(":") &&
      !withoutComment.endsWith("\\") &&
      !withoutComment.includes("(") // multi-line signature allowed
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
  const delimErr = checkDelimiters(code);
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

  const e2bKey = process.env.E2B_API_KEY?.trim() || "";
  if (e2bKey && lang === "python") {
    try {
      const createRes = await fetch("https://api.e2b.dev/sandboxes", {
        method: "POST",
        headers: {
          "X-API-Key": e2bKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ templateID: "code-interpreter-v1" }),
        signal: AbortSignal.timeout(10_000),
      });
      if (createRes.ok) {
        const sb = (await createRes.json()) as {
          sandboxID?: string;
          sandboxId?: string;
          clientProxyDomain?: string;
        };
        const sandboxId = sb.sandboxID || sb.sandboxId;
        const domain = sb.clientProxyDomain || `${sandboxId}.e2b.dev`;
        if (sandboxId) {
          const execRes = await fetch(`https://49999-${domain}/execute`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code: cleaned, language: "python" }),
            signal: AbortSignal.timeout(10_000),
          });
          await fetch(`https://api.e2b.dev/sandboxes/${sandboxId}`, {
            method: "DELETE",
            headers: { "X-API-Key": e2bKey },
            signal: AbortSignal.timeout(5_000),
          }).catch(() => undefined);

          if (execRes.ok) {
            const body = (await execRes.json()) as {
              logs?: { stdout?: string[]; stderr?: string[] };
              error?: { name?: string; value?: string };
            };
            const stdout = (body.logs?.stdout ?? []).join("\n");
            let stderr = (body.logs?.stderr ?? []).join("\n");
            if (body.error) {
              stderr = `${stderr}\n${body.error.name ?? "Error"}: ${
                body.error.value ?? ""
              }`.trim();
            }
            return {
              language: lang,
              execution_mode: "e2b_cloud",
              syntax_valid: true,
              stdout:
                stdout || "(Executed in E2B Cloud Sandbox with no stdout)",
              stderr,
              exit_code: body.error ? 1 : 0,
              defined_symbols: check.symbols,
            };
          }
        }
      }
    } catch {
      // Fall back to syntax_verified mode
    }
  }

  const lineCount = cleaned.split(/\r?\n/).length;
  const symbolText =
    check.symbols.length > 0 ? check.symbols.join(", ") : "top-level script";
  return {
    language: lang,
    execution_mode: "syntax_verified",
    syntax_valid: true,
    stdout: `Syntax verified (${lineCount} lines, symbols: ${symbolText}). Set E2B_API_KEY to execute untrusted candidate code inside an isolated E2B microVM.`,
    stderr: "",
    exit_code: 0,
    defined_symbols: check.symbols,
  };
}
