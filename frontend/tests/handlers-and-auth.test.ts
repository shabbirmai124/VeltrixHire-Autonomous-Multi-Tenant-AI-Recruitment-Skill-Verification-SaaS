import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  DEMO_JOB_BACKEND_ID,
  DEMO_PENDING_ASSESSMENT_ID,
} from "@/lib/server/demo-data";
import {
  handleAddNote,
  handleAnalyticsOverview,
  handleApplyToJob,
  handleBillingStatus,
  handleBillingUpgradeRequest,
  handleCreateJob,
  handleDeleteAccount,
  handleDemoWorkspace,
  handleExportCsv,
  handleGetAssessment,
  handleHealth,
  handleInviteTeamMember,
  handleJobLeaderboard,
  handleListEmployerJobs,
  handleListNotes,
  handleListPublicJobs,
  handleListTeamMembers,
  handlePolishJob,
  handleRemoveTeamMember,
  handleRunCode,
  handleSemanticSearch,
  handleStartAssessment,
  handleSubmitAssessment,
  handleTelemetry,
  handleUpdateStage,
  HttpError,
  mapErrorToResponse,
} from "@/lib/server/handlers";
import {
  authenticateEmployerLocal,
  hashLocalPassword,
  LOCAL_SESSION_COOKIE,
  revokeLocalSessionToken,
  signLocalSessionToken,
  verifyLocalPassword,
  verifyLocalSessionToken,
} from "@/lib/server/local-auth";
import {
  DEMO_ACCOUNT_EMAIL,
  DEMO_ACCOUNT_PASSWORD,
  resetMemoryStore,
} from "@/lib/server/store";

function buildSessionCookieHeader(params: {
  employerId: string;
  email: string;
  companyName: string;
  role?: "owner" | "recruiter" | "reviewer";
}): string {
  const token = signLocalSessionToken({
    employer_id: params.employerId,
    actor_user_id: params.employerId,
    email: params.email,
    company_name: params.companyName,
    role: params.role ?? "owner",
  });
  return `${LOCAL_SESSION_COOKIE}=${encodeURIComponent(token)}`;
}

describe("local authentication and full API handler lifecycle", () => {
  beforeEach(() => {
    resetMemoryStore();
  });

  it("verifies demo workspace health and enriched 3-role seed dataset", async () => {
    const health = await handleHealth();
    assert.equal(health.status, "ok");

    const demo = await handleDemoWorkspace();
    assert.equal(demo.jobs.length, 3);
    const totalApplicants = demo.jobs.reduce(
      (sum, job) => sum + job.applicant_count,
      0
    );
    assert.equal(totalApplicants, 14);

    const publicJobs = await handleListPublicJobs("Distributed", null);
    assert.equal(publicJobs.length, 1);
    assert.match(publicJobs[0].title, /Distributed Systems/);
  });

  it("hashes passwords with scrypt and validates signed HMAC cookie sessions", () => {
    const { salt, hash } = hashLocalPassword("StrongPass123!");
    assert.equal(verifyLocalPassword("StrongPass123!", salt, hash), true);
    assert.equal(verifyLocalPassword("WrongPass!", salt, hash), false);

    const demoStore = resetMemoryStore();
    const demoAcc = demoStore.accounts.get(DEMO_ACCOUNT_EMAIL);
    assert.ok(demoAcc);
    assert.equal(
      verifyLocalPassword(
        DEMO_ACCOUNT_PASSWORD,
        demoAcc.password_salt,
        demoAcc.password_hash
      ),
      true
    );

    const cookie = buildSessionCookieHeader({
      employerId: demoAcc.employer_id,
      email: demoAcc.email,
      companyName: demoAcc.company_name,
    });
    const employer = authenticateEmployerLocal(null, cookie);
    assert.ok(employer);
    assert.equal(employer.id, demoAcc.employer_id);
    assert.equal(authenticateEmployerLocal(null, "invalid=cookie"), null);
  });

  it("runs complete employer workflow without Supabase: job creation, quota guard, leaderboard, CSV injection escape, notes, analytics & team", async () => {
    const employerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const store = resetMemoryStore();
    store.employers.set(employerId, {
      id: employerId,
      company_name: "NovaScale Labs",
      email: "founder@novascale.io",
      plan_tier: "free_pilot",
      max_screenings: 15,
      screenings_used: 0,
      calendly_url: "https://cal.example.com/novascale",
    });

    const cookie = buildSessionCookieHeader({
      employerId,
      email: "founder@novascale.io",
      companyName: "NovaScale Labs",
    });

    const polished = await handlePolishJob(
      null,
      {
        title: "Staff Platform Engineer",
        experience_level: "Senior",
        required_skills: ["Go", "PostgreSQL", "Kubernetes"],
        rough_bullets: "Build resilient multi-tenant storage and telemetry",
      },
      cookie
    );
    assert.ok(polished.polished_description.length > 50);

    const createdJob = await handleCreateJob(
      null,
      {
        title: "Staff Platform Engineer",
        department: "Infrastructure",
        experience_level: "Senior",
        location: "Remote",
        required_skills: ["Python", "PostgreSQL", "FastAPI", "Docker"],
        description:
          "Own distributed telemetry ingestion pipelines, multi-tenant Postgres RLS boundaries, and low-latency API gateways.",
      },
      cookie
    );
    assert.equal(createdJob.is_active, true);

    const jobsList = await handleListEmployerJobs(null, cookie);
    assert.equal(jobsList.length, 1);

    // Free Pilot allows only 1 active job at a time
    await assert.rejects(
      () =>
        handleCreateJob(
          null,
          {
            title: "Second Active Job",
            required_skills: ["TypeScript"],
            description:
              "This should trigger a 402 plan quota enforcement error when Free Pilot already has one active pipeline.",
          },
          cookie
        ),
      (err: unknown) => err instanceof HttpError && err.status === 402
    );

    // Candidate applies with a valid PDF resume
    const pdfPayload = Buffer.from(
      "%PDF-1.4\nstream\nBT (=MaliciousName Candidate built Python FastAPI PostgreSQL pgvector Docker distributed services with 6 years experience github.com/cand) Tj ET\nendstream\n%%EOF"
    );
    const formData = new FormData();
    formData.set(
      "file",
      new File([pdfPayload], "candidate-resume.pdf", {
        type: "application/pdf",
      })
    );
    formData.set("candidate_name", "=cmd('calc')");
    formData.set("candidate_email", "evil@example.com");

    const applied = await handleApplyToJob(createdJob.id, formData);
    assert.ok(applied.match_score > 0);

    // CSV export must neutralize spreadsheet formula prefixes
    const csv = await handleExportCsv(null, createdJob.id, cookie);
    assert.ok(csv.includes(`"'=cmd('calc')"`));

    const searchMatches = await handleSemanticSearch(
      null,
      createdJob.id,
      { query: "Python PostgreSQL Docker" },
      cookie
    );
    assert.equal(searchMatches.length, 1);

    await handleUpdateStage(null, applied.application_id, "Shortlisted", cookie);
    const note = await handleAddNote(
      null,
      applied.application_id,
      "Strong systems fundamentals during review.",
      cookie
    );
    assert.equal(note.author_email, "founder@novascale.io");
    const notes = await handleListNotes(null, applied.application_id, cookie);
    assert.equal(notes.length, 1);

    const board = await handleJobLeaderboard(null, createdJob.id, cookie);
    assert.equal(board.candidates[0].stage, "Shortlisted");

    const analytics = await handleAnalyticsOverview(null, cookie);
    assert.equal(analytics.total_jobs, 1);
    assert.equal(analytics.total_applicants, 1);
    assert.ok(analytics.recent_traces.length >= 2);

    const billing = await handleBillingStatus(null, cookie);
    assert.equal(billing.screenings_used, 1);

    const member = await handleInviteTeamMember(
      null,
      { email: "reviewer@novascale.io", role: "reviewer" },
      cookie
    );
    assert.equal((await handleListTeamMembers(null, cookie)).length, 1);
    await handleRemoveTeamMember(null, member.id, cookie);
    assert.equal((await handleListTeamMembers(null, cookie)).length, 0);
  });

  it("enforces job ownership isolation and runs 12-minute live assessment flow", async () => {
    const store = resetMemoryStore();
    const attackerId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    store.employers.set(attackerId, {
      id: attackerId,
      company_name: "Other Org",
      email: "attacker@other.org",
      plan_tier: "free_pilot",
      max_screenings: 15,
      screenings_used: 0,
      calendly_url: null,
    });
    const attackerCookie = buildSessionCookieHeader({
      employerId: attackerId,
      email: "attacker@other.org",
      companyName: "Other Org",
    });

    await assert.rejects(
      () => handleJobLeaderboard(null, DEMO_JOB_BACKEND_ID, attackerCookie),
      (err: unknown) => err instanceof HttpError && err.status === 403
    );

    const lobby = await handleGetAssessment(DEMO_PENDING_ASSESSMENT_ID);
    assert.equal(lobby.status, "pending");
    assert.equal(lobby.questions.length, 0);

    const started = await handleStartAssessment(DEMO_PENDING_ASSESSMENT_ID);
    assert.equal(started.status, "in_progress");
    assert.equal(started.questions.length, 3);
    assert.equal(
      "expected_concepts" in (started.questions[0] as unknown as Record<string, unknown>),
      false
    );

    const telemetry = await handleTelemetry(DEMO_PENDING_ASSESSMENT_ID, {
      tab_switches: 1,
      paste_burst_count: 0,
    });
    assert.equal(telemetry.tab_switches, 1);

    const execResult = await handleRunCode(DEMO_PENDING_ASSESSMENT_ID, {
      language: "python",
      code: "def handle_backpressure(queue_depth: int) -> str:\n    return '429' if queue_depth > 1000 else '200'",
    });
    assert.equal(execResult.syntax_valid, true);

    const graded = await handleSubmitAssessment(DEMO_PENDING_ASSESSMENT_ID, {
      answers: started.questions.map((q) => ({
        question_id: q.id,
        answer:
          "Use bounded async queues with circuit breakers, explicit 429 Retry-After headers, WAL durability, idempotency keys, and pgvector HNSW tuning.",
      })),
      tab_switches: 1,
      paste_burst_count: 0,
      sandbox_language: "python",
      sandbox_code:
        "def handle_backpressure(queue_depth: int) -> str:\n    return '429' if queue_depth > 1000 else '200'",
      sandbox_output: execResult.stdout,
    });
    assert.equal(graded.status, "graded");
    assert.ok(graded.technical_score >= 60);
    assert.ok(graded.final_score > 0);

    // Double submission is rejected
    await assert.rejects(
      () =>
        handleSubmitAssessment(DEMO_PENDING_ASSESSMENT_ID, {
          answers: [],
        }),
      (err: unknown) => err instanceof HttpError && err.status === 400
    );
  });

  it("revokes session tokens on logout, validates billing payment methods, generates 500 correlation IDs, and deletes owner workspaces", async () => {
    const store = resetMemoryStore();
    const ownerId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    store.employers.set(ownerId, {
      id: ownerId,
      company_name: "DeleteTest Corp",
      email: "owner@deletetest.dev",
      plan_tier: "free_pilot",
      max_screenings: 15,
      screenings_used: 0,
      calendly_url: null,
    });
    const { salt, hash } = hashLocalPassword("SecurePass99!");
    store.accounts.set("owner@deletetest.dev", {
      id: ownerId,
      employer_id: ownerId,
      email: "owner@deletetest.dev",
      company_name: "DeleteTest Corp",
      role: "owner",
      password_salt: salt,
      password_hash: hash,
      created_at: new Date().toISOString(),
    });

    const token = signLocalSessionToken({
      employer_id: ownerId,
      actor_user_id: ownerId,
      email: "owner@deletetest.dev",
      company_name: "DeleteTest Corp",
      role: "owner",
    });
    assert.ok(verifyLocalSessionToken(token));

    // Invalid billing payment_method is rejected cleanly with 400
    const cookie = `${LOCAL_SESSION_COOKIE}=${encodeURIComponent(token)}`;
    await assert.rejects(
      () =>
        handleBillingUpgradeRequest(
          null,
          { payment_method: "crypto_invalid", contact_phone: "+15550109999" },
          cookie
        ),
      (err: unknown) => err instanceof HttpError && err.status === 400
    );

    const details = {
      payment_method: "bkash",
      contact_phone: "+880 1700000000",
      transaction_reference: "demo-ref",
      notes: "Monday",
    };
    const request = await handleBillingUpgradeRequest(null, details, cookie);
    assert.equal("contact_phone" in request, false);
    assert.equal(store.billingRequests[0].employer_id, ownerId);
    assert.equal(store.billingRequests[0].transaction_reference, "demo-ref");
    const status = await handleBillingStatus(null, cookie);
    assert.equal(status.pending_request_id, request.id);
    assert.equal(status.plan_tier, "free_pilot");
    assert.equal(status.stripe_payment_link, null);
    await assert.rejects(
      () => handleBillingUpgradeRequest(null, details, cookie),
      (err: unknown) => err instanceof HttpError && err.status === 409
    );

    // Non-owner role cannot delete workspace
    const reviewerToken = signLocalSessionToken({
      employer_id: ownerId,
      actor_user_id: "reviewer-1",
      email: "rev@deletetest.dev",
      company_name: "DeleteTest Corp",
      role: "reviewer",
    });
    await assert.rejects(
      () =>
        handleDeleteAccount(
          null,
          `${LOCAL_SESSION_COOKIE}=${encodeURIComponent(reviewerToken)}`
        ),
      (err: unknown) => err instanceof HttpError && err.status === 403
    );

    const reviewer = await handleBillingStatus(`Bearer ${reviewerToken}`);
    assert.equal(reviewer.can_manage, false);
    assert.equal(reviewer.pending_request_id, null);
    await assert.rejects(
      () => handleBillingUpgradeRequest(`Bearer ${reviewerToken}`, details),
      (err: unknown) => err instanceof HttpError && err.status === 403
    );

    // Owner deletion wipes employer, credentials, and revokes active token
    const deleted = await handleDeleteAccount(null, cookie);
    assert.equal(deleted.ok, true);
    assert.equal(store.billingRequests.length, 0);
    assert.equal(store.employers.has(ownerId), false);
    assert.equal(store.accounts.has("owner@deletetest.dev"), false);
    assert.equal(verifyLocalSessionToken(token), null);

    // Separate token revocation blacklist check
    const tempToken = signLocalSessionToken({
      employer_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      actor_user_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      email: "temp@example.dev",
      company_name: "Temp Org",
      role: "owner",
    });
    assert.ok(verifyLocalSessionToken(tempToken));
    assert.equal(revokeLocalSessionToken(tempToken), true);
    assert.equal(verifyLocalSessionToken(tempToken), null);

    // Unhandled internal error includes correlation_id without leaking details
    const mapped = mapErrorToResponse(new Error("Sensitive internal trace"));
    assert.equal(mapped.status, 500);
    assert.equal(mapped.detail, "Internal server error.");
    assert.ok(mapped.correlation_id && mapped.correlation_id.length >= 16);
  });
});
