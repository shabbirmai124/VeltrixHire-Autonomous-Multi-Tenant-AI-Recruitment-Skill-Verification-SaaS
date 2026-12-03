"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const sandbox_1 = require("@/lib/server/sandbox");
(0, node_test_1.describe)("code sandbox syntax verification", () => {
    (0, node_test_1.it)("verifies valid Python code and extracts defined symbols", async () => {
        const res = await (0, sandbox_1.executeCandidateCode)("python", "def idempotency_key(req_id: str) -> str:\n    return f'tx:{req_id}'\n\nclass RetryPolicy:\n    pass");
        strict_1.default.equal(res.language, "python");
        strict_1.default.equal(res.syntax_valid, true);
        strict_1.default.equal(res.exit_code, 0);
        strict_1.default.deepEqual(res.defined_symbols, ["idempotency_key", "RetryPolicy"]);
    });
    (0, node_test_1.it)("verifies valid TypeScript code and extracts functions/interfaces", async () => {
        const res = await (0, sandbox_1.executeCandidateCode)("typescript", "export interface ScoreCard { score: number }\nexport async function rankCandidate(score: number): Promise<number> {\n  return Math.min(100, score);\n}");
        strict_1.default.equal(res.language, "typescript");
        strict_1.default.equal(res.syntax_valid, true);
        strict_1.default.ok(res.defined_symbols.includes("ScoreCard"));
        strict_1.default.ok(res.defined_symbols.includes("rankCandidate"));
    });
    (0, node_test_1.it)("reports Python missing-colon and unclosed-delimiter errors cleanly", async () => {
        const missingColon = await (0, sandbox_1.executeCandidateCode)("python", "if True\n    print('broken')");
        strict_1.default.equal(missingColon.syntax_valid, false);
        strict_1.default.equal(missingColon.exit_code, 1);
        strict_1.default.ok(missingColon.stderr.includes("expected ':'"));
        const unclosed = await (0, sandbox_1.executeCandidateCode)("typescript", "function broken( { return 1; }");
        strict_1.default.equal(unclosed.syntax_valid, false);
        strict_1.default.ok(unclosed.stderr.includes("unmatched") || unclosed.stderr.includes("unclosed"));
    });
    (0, node_test_1.it)("rejects empty editors and unsupported languages", async () => {
        await strict_1.default.rejects(() => (0, sandbox_1.executeCandidateCode)("python", "   "), (err) => err instanceof sandbox_1.SandboxValidationError);
        await strict_1.default.rejects(() => (0, sandbox_1.executeCandidateCode)("ruby", "puts 'hello'"), (err) => err instanceof sandbox_1.SandboxValidationError);
    });
    (0, node_test_1.it)("ignores unmatched delimiters in comments and multiline Python docstrings", async () => {
        const pyRes = await (0, sandbox_1.executeCandidateCode)("python", 'def normalize(s: str) -> str:\n    """\n    Normalize payload: ensure unmatched ( [ { in docstring\n    and line ending with colon if missed: do not trip syntax\n    """\n    # comment with unmatched )\n    return s.strip()');
        strict_1.default.equal(pyRes.syntax_valid, true);
        const tsRes = await (0, sandbox_1.executeCandidateCode)("typescript", "// unmatched [ and (\nexport function ping(): string {\n  /* unmatched } */\n  return 'ok';\n}");
        strict_1.default.equal(tsRes.syntax_valid, true);
    });
});
