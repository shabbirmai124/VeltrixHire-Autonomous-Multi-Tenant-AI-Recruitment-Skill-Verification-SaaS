import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  executeCandidateCode,
  SandboxValidationError,
} from "@/lib/server/sandbox";

describe("code sandbox syntax verification", () => {
  it("verifies valid Python code and extracts defined symbols", async () => {
    const res = await executeCandidateCode(
      "python",
      "def idempotency_key(req_id: str) -> str:\n    return f'tx:{req_id}'\n\nclass RetryPolicy:\n    pass"
    );
    assert.equal(res.language, "python");
    assert.equal(res.syntax_valid, true);
    assert.equal(res.exit_code, 0);
    assert.deepEqual(res.defined_symbols, ["idempotency_key", "RetryPolicy"]);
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
});
