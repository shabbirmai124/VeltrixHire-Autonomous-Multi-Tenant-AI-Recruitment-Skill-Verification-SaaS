import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  executeCandidateCode,
  SandboxValidationError,
} from "@/lib/server/sandbox";

describe("code sandbox syntax verification", () => {
  it("executes valid Python code via real Python 3 sandbox and extracts defined symbols", async () => {
    const res = await executeCandidateCode(
      "python",
      "def idempotency_key(req_id: str) -> str:\n    return f'tx:{req_id}'\n\nclass RetryPolicy:\n    pass\n\nprint(idempotency_key('ord_42'))"
    );
    assert.equal(res.language, "python");
    assert.equal(res.syntax_valid, true);
    assert.equal(res.exit_code, 0);
    assert.equal(res.execution_mode, "python3_sandbox");
    assert.equal(res.stdout, "tx:ord_42");
    assert.deepEqual(res.defined_symbols, ["idempotency_key", "RetryPolicy"]);

    const blocked = await executeCandidateCode("python", "import os\nprint(os.getcwd())");
    assert.equal(blocked.exit_code, 1);
    assert.equal(blocked.execution_mode, "sandbox_policy_blocked");
    assert.ok(blocked.stderr.includes("Blocked import"));
  });

  it("verifies valid TypeScript code and extracts functions/interfaces", async () => {
    const res = await executeCandidateCode(
      "typescript",
      "export interface ScoreCard { score: number }\nexport async function rankCandidate(score: number): Promise<number> {\n  return Math.min(100, score);\n}"
    );
    assert.equal(res.language, "typescript");
    assert.equal(res.syntax_valid, true);
    assert.ok(res.defined_symbols.includes("ScoreCard"));
    assert.ok(res.defined_symbols.includes("rankCandidate"));
  });

  it("reports Python missing-colon and unclosed-delimiter errors cleanly", async () => {
    const missingColon = await executeCandidateCode(
      "python",
      "if True\n    print('broken')"
    );
    assert.equal(missingColon.syntax_valid, false);
    assert.equal(missingColon.exit_code, 1);
    assert.ok(missingColon.stderr.includes("expected ':'"));

    const unclosed = await executeCandidateCode(
      "typescript",
      "function broken( { return 1; }"
    );
    assert.equal(unclosed.syntax_valid, false);
    assert.ok(unclosed.stderr.includes("unmatched") || unclosed.stderr.includes("unclosed"));
  });

  it("rejects empty editors and unsupported languages", async () => {
    await assert.rejects(
      () => executeCandidateCode("python", "   "),
      (err: unknown) => err instanceof SandboxValidationError
    );
    await assert.rejects(
      () => executeCandidateCode("ruby", "puts 'hello'"),
      (err: unknown) => err instanceof SandboxValidationError
    );
  });

  it("ignores unmatched delimiters in comments and multiline Python docstrings", async () => {
    const pyRes = await executeCandidateCode(
      "python",
      'def normalize(s: str) -> str:\n    """\n    Normalize payload: ensure unmatched ( [ { in docstring\n    and line ending with colon if missed: do not trip syntax\n    """\n    # comment with unmatched )\n    return s.strip()'
    );
    assert.equal(pyRes.syntax_valid, true);

    const tsRes = await executeCandidateCode(
      "typescript",
      "// unmatched [ and (\nexport function ping(): string {\n  /* unmatched } */\n  return 'ok';\n}"
    );
    assert.equal(tsRes.syntax_valid, true);
  });

  it("disables host Python in Next.js production builds even without ENVIRONMENT", async () => {
    const env: Record<string, string | undefined> = process.env;
    const saved = { NODE_ENV: env.NODE_ENV, ENVIRONMENT: env.ENVIRONMENT, E2B_API_KEY: env.E2B_API_KEY };
    try {
      env.NODE_ENV = "production";
      delete env.ENVIRONMENT;
      delete env.E2B_API_KEY;
      const result = await executeCandidateCode("python", "print(42)");
      assert.equal(result.execution_mode, "syntax_verified");
      assert.notEqual(result.stdout, "42");
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete env[key];
        else env[key] = value;
      }
    }
  });

  it("disables host Python subprocess execution when ENVIRONMENT=production", async () => {
    const prevEnv = process.env.ENVIRONMENT;
    const prevE2b = process.env.E2B_API_KEY;
    try {
      process.env.ENVIRONMENT = "production";
      delete process.env.E2B_API_KEY;
      const res = await executeCandidateCode("python", "print('should not execute')");
      assert.equal(res.execution_mode, "syntax_verified");
      assert.equal(res.syntax_valid, true);
      assert.ok(res.stdout.includes("E2B sandbox"));
    } finally {
      if (prevEnv === undefined) delete process.env.ENVIRONMENT;
      else process.env.ENVIRONMENT = prevEnv;
      if (prevE2b === undefined) delete process.env.E2B_API_KEY;
      else process.env.E2B_API_KEY = prevE2b;
    }
  });
});
