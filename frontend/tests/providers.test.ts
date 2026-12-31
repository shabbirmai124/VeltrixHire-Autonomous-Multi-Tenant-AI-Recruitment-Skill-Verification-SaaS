import { test } from "node:test";
import assert from "node:assert/strict";
import { Sandbox } from "@e2b/code-interpreter";
import { executeCandidateCode } from "@/lib/server/sandbox";
import { generateEmbedding } from "@/lib/server/ai";
import { sendAssessmentInviteEmail } from "@/lib/server/email";
import { exportUsage } from "@/lib/server/telemetry";

test("production providers use isolated execution, real vectors and minimal telemetry", async t => {
  const original = process.env;
  process.env = { ...original, ENVIRONMENT: "production", GEMINI_API_KEY: "test", E2B_API_KEY: "test",
    APP_PUBLIC_URL: "https://app.example.org", RESEND_API_KEY: "test",
    LANGFUSE_PUBLIC_KEY: "public", LANGFUSE_SECRET_KEY: "private", LANGFUSE_HOST: "https://cloud.langfuse.com" };
  t.after(() => { process.env = original; });
  const calls: { url: string; body: string }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, body: String(init.body) });
    return Response.json({ embedding: { values: Array(calls.length === 1 ? 768 : 2).fill(1) } });
  });
  const { vector } = await generateEmbedding("sample");
  assert.equal(vector.length, 768);
  assert.ok(!calls[0].url.includes("key="));
  await assert.rejects(generateEmbedding("sample"), /AI processing is unavailable/);
  const result = await sendAssessmentInviteEmail({
    candidateName: "<Test>", candidateEmail: "test@example.org", companyName: "Example",
    jobTitle: "Engineer", assessmentUrl: "/assessment/token", minutes: 17, matchScore: 80,
  });
  assert.equal(result.sent, true);
  assert.match(calls[2].body, /&lt;Test&gt;/);
  assert.match(calls[2].body, /17/);
  assert.ok(calls[2].body.includes("https://app.example.org/assessment/token"));
  const trace = { operation: "search", model: "test", prompt_tokens: 1, completion_tokens: 0,
    latency_ms: 5, employer_id: "sensitive" };
  await exportUsage(trace);
  assert.ok(!calls[3].body.includes("sensitive"));
  assert.match(calls[3].body, /trace-create/);
  let killed = false;
  let internet = true;
  t.mock.method(Sandbox, "create", async (config: { allowInternetAccess: boolean }) => {
    internet = config.allowInternetAccess;
    return { runCode: async () => { throw new Error("timeout"); }, kill: async () => { killed = true; } };
  });
  const run = await executeCandidateCode("python", "print(1)");
  assert.equal(run.execution_mode, "disabled_in_production");
  assert.equal(internet, false);
  assert.equal(killed, true);
});
