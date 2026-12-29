import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  DEMO_PENDING_ASSESSMENT_ID,
} from "@/lib/server/demo-data";
import {
  handleAnalyticsOverview,
  handleApplyToJob,
  handleBulkUpdateStage,
  handleCreateJob,
  handleDeleteJob,
  handleExportAuditCsv,
  handleGetAssessment,
  handleGetPublicJob,
  handleInviteTeamMember,
  handleListAuditLogs,
  handleListCandidates,
  handleListEmployerJobs,
  handleListPublicJobs,
  handleRunCode,
  handleStartAssessment,
  handleUpdateJob,
  handleUpdateTeamMemberRole,
  handleUpdateTeamSettings,
  HttpError,
} from "@/lib/server/handlers";
import {
  LOCAL_SESSION_COOKIE,
  signLocalSessionToken,
} from "@/lib/server/local-auth";
import { resetMemoryStore } from "@/lib/server/store";
import { escapeCsvCell, sanitizeExternalUrl } from "@/lib/url";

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

describe("enterprise features, security guards, and bug fixes", () => {
  beforeEach(() => {
    resetMemoryStore();
  });

  it("sanitizes external URLs and neutralizes CSV formula injection cells", () => {
    assert.equal(sanitizeExternalUrl("https://cal.com/veltrix/intro"), "https://cal.com/veltrix/intro");
    assert.equal(sanitizeExternalUrl("http://localhost:3000/test"), "http://localhost:3000/test");
    assert.equal(sanitizeExternalUrl("javascript:alert(1)"), null);
    assert.equal(sanitizeExternalUrl("data:text/html,<script>alert(1)</script>"), null);
    assert.equal(sanitizeExternalUrl("vbscript:msgbox(1)"), null);
    assert.equal(sanitizeExternalUrl("   "), null);

    assert.equal(escapeCsvCell("=CMD('calc')"), `"'=CMD('calc')"`);
    assert.equal(escapeCsvCell("+SUM(A1:A2)"), `"'${"+SUM(A1:A2)"}"`);
    assert.equal(escapeCsvCell("-1+2"), `"'-1+2"`);
    assert.equal(escapeCsvCell("@HYPERLINK(\"evil\")"), `"'@HYPERLINK(""evil"")"`);
    assert.equal(escapeCsvCell("Normal Candidate"), `"Normal Candidate"`);
  });

  it("rejects unsafe URLs on job calendly_url, workspace settings, and candidate portfolio links", async () => {
    const employerId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const store = resetMemoryStore();
    store.employers.set(employerId, {
      id: employerId,
      company_name: "Aegis Cloud",
      email: "owner@aegis.io",
      plan_tier: "pro_monthly",
      max_screenings: 999,
      screenings_used: 0,
      calendly_url: null,
    });
    const cookie = buildSessionCookieHeader({
      employerId,
      email: "owner@aegis.io",
      companyName: "Aegis Cloud",
    });

    await assert.rejects(
      () =>
        handleCreateJob(
          null,
          {
            title: "Security Architect",
            required_skills: ["Rust", "PostgreSQL"],
            description: "Design zero-trust network boundaries and telemetry verification.",
            calendly_url: "javascript:alert(document.cookie)",
          },
          cookie
        ),
      (err: unknown) => err instanceof HttpError && err.status === 400
    );

    await assert.rejects(
      () =>
        handleUpdateTeamSettings(
          null,
          { calendly_url: "data:text/html,<h1>phish</h1>" },
          cookie
        ),
      (err: unknown) => err instanceof HttpError && err.status === 400
    );

    const job = await handleCreateJob(
      null,
      {
        title: "Security Architect",
        required_skills: ["Rust", "PostgreSQL"],
        description: "Design zero-trust network boundaries and telemetry verification.",
        calendly_url: "https://cal.com/aegis/security",
      },
      cookie
    );

    const pdfPayload = Buffer.from(
      "%PDF-1.4\nstream\nBT (Jane Doe Rust PostgreSQL security architect 7 years) Tj ET\nendstream\n%%EOF"
    );
    const badForm = new FormData();
    badForm.set("file", new File([pdfPayload], "resume.pdf", { type: "application/pdf" }));
    badForm.set("candidate_name", "Jane Doe");
    badForm.set("candidate_email", "jane@aegis.io");
    badForm.set("linkedin_github_url", "javascript:alert(1)");

    await assert.rejects(
      () => handleApplyToJob(job.id, badForm),
      (err: unknown) => err instanceof HttpError && err.status === 400
    );
  });

  it("supports configuring pass_threshold & assessment_minutes, updating jobs, and deleting pipelines cleanly", async () => {
    const employerId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const store = resetMemoryStore();
    store.employers.set(employerId, {
      id: employerId,
      company_name: "Helios AI",
      email: "talent@helios.ai",
      plan_tier: "pro_monthly",
      max_screenings: 999,
      screenings_used: 0,
      calendly_url: null,
    });
    const cookie = buildSessionCookieHeader({
      employerId,
      email: "talent@helios.ai",
      companyName: "Helios AI",
    });

    const created = await handleCreateJob(
      null,
      {
        title: "ML Systems Engineer",
        department: "Core AI",
        experience_level: "Senior",
        location: "Remote",
        required_skills: ["Python", "PyTorch", "CUDA"],
        description:
          "Build high-throughput distributed inference services with deterministic latency budgets.",
        pass_threshold: 55,
        assessment_minutes: 20,
      },
      cookie
    );

    assert.equal(created.pass_threshold, 55);
    assert.equal(created.assessment_minutes, 20);

    const publicJob = await handleGetPublicJob(created.id);
    assert.equal(publicJob.pass_threshold, 55);
    assert.equal(publicJob.assessment_minutes, 20);

    const pdfPayload = Buffer.from(
      "%PDF-1.4\nstream\nBT (Alex Rivera Python PyTorch CUDA inference engineer 5 years experience) Tj ET\nendstream\n%%EOF"
    );
    const formData = new FormData();
    formData.set("file", new File([pdfPayload], "alex.pdf", { type: "application/pdf" }));
    formData.set("candidate_name", "Alex Rivera");
    formData.set("candidate_email", "alex@helios.ai");
    const applied = await handleApplyToJob(created.id, formData);

    assert.equal(applied.qualified_for_assessment, true);
    const assessLobby = await handleGetAssessment(applied.application_id);
    assert.equal(assessLobby.time_limit_seconds, 20 * 60);

    const updated = await handleUpdateJob(
      null,
      created.id,
      {
        title: "Principal ML Systems Engineer",
        pass_threshold: 85,
        assessment_minutes: 15,
        is_active: false,
      },
      cookie
    );
    assert.equal(updated.title, "Principal ML Systems Engineer");
    assert.equal(updated.pass_threshold, 85);
    assert.equal(updated.assessment_minutes, 15);
    assert.equal(updated.is_active, false);
    assert.equal(updated.applicant_count, 1);

    await handleDeleteJob(null, created.id, cookie);
    const jobsAfterDelete = await handleListEmployerJobs(null, cookie);
    assert.equal(jobsAfterDelete.length, 0);
    const publicJobs = await handleListPublicJobs("Principal ML", null);
    assert.equal(publicJobs.length, 0);
  });

  it("filters Talent Pool candidates, performs bulk stage updates, updates team roles, and records auditable CSV logs", async () => {
    const store = resetMemoryStore();
    const demoAccount = Array.from(store.accounts.values())[0];
    assert.ok(demoAccount);

    const cookie = buildSessionCookieHeader({
      employerId: demoAccount.employer_id,
      email: demoAccount.email,
      companyName: demoAccount.company_name,
      role: "owner",
    });

    const allCandidates = await handleListCandidates(null, {}, cookie);
    assert.equal(allCandidates.length, 14);

    const flaggedOnly = await handleListCandidates(
      null,
      { integrity: "flagged" },
      cookie
    );
    assert.ok(flaggedOnly.length > 0);
    assert.ok(
      flaggedOnly.every(
        (c) => c.tab_switches > 0 || c.paste_burst_count > 0 || c.overtime_flagged
      )
    );

    const cleanHighScorers = await handleListCandidates(
      null,
      { integrity: "clean", min_score: 75 },
      cookie
    );
    assert.ok(cleanHighScorers.length > 0);
    assert.ok(
      cleanHighScorers.every(
        (c) =>
          c.final_score >= 75 &&
          c.tab_switches === 0 &&
          c.paste_burst_count === 0 &&
          !c.overtime_flagged
      )
    );

    const targetIds = cleanHighScorers.slice(0, 2).map((c) => c.id);
    const bulkRes = await handleBulkUpdateStage(
      null,
      { application_ids: targetIds, stage: "Shortlisted" },
      cookie
    );
    assert.equal(bulkRes.updated_count, targetIds.length);
    assert.equal(bulkRes.stage, "Shortlisted");

    await assert.rejects(
      () =>
        handleBulkUpdateStage(
          null,
          { application_ids: targetIds, stage: "InvalidStage" },
          cookie
        ),
      (err: unknown) => err instanceof HttpError && err.status === 400
    );

    const invited = await handleInviteTeamMember(
      null,
      { email: "vp-eng@demo.io", role: "reviewer" },
      cookie
    );
    const updatedMember = await handleUpdateTeamMemberRole(
      null,
      invited.id,
      { role: "recruiter" },
      cookie
    );
    assert.equal(updatedMember.role, "recruiter");

    await assert.rejects(
      () =>
        handleUpdateTeamMemberRole(
          null,
          invited.id,
          { role: "superadmin" },
          cookie
        ),
      (err: unknown) => err instanceof HttpError && err.status === 400
    );

    const logs = await handleListAuditLogs(null, null, cookie);
    assert.ok(logs.some((l) => l.action === "candidate.bulk_stage_changed"));
    assert.ok(logs.some((l) => l.action === "team.role_updated"));

    const csv = await handleExportAuditCsv(null, cookie);
    assert.ok(csv.includes("Timestamp"));
    assert.ok(csv.includes("candidate.bulk_stage_changed"));

    const analytics = await handleAnalyticsOverview(null, cookie);
    assert.ok((analytics.clean_sessions_count ?? 0) > 0);
    assert.ok((analytics.flagged_sessions_count ?? 0) > 0);
    assert.equal(analytics.job_breakdown?.length, 3);
  });

  it("restores saved sandbox code and execution output when reloading an active assessment", async () => {
    await handleStartAssessment(DEMO_PENDING_ASSESSMENT_ID);
    const codeSnippet =
      "def idempotency_key(req_id: str) -> str:\n    return f'vtx:{req_id}'\nprint(idempotency_key('abc123'))";

    const runRes = await handleRunCode(DEMO_PENDING_ASSESSMENT_ID, {
      language: "python",
      code: codeSnippet,
    });
    assert.equal(runRes.syntax_valid, true);

    const reloaded = await handleGetAssessment(DEMO_PENDING_ASSESSMENT_ID);
    assert.equal(reloaded.status, "in_progress");
    assert.equal(reloaded.sandbox_language, "python");
    assert.equal(reloaded.sandbox_code, codeSnippet);
    assert.ok(reloaded.sandbox_output && reloaded.sandbox_output.length > 0);
  });

  it("isolates in-memory AI evaluation traces strictly per employer workspace", async () => {
    const store = resetMemoryStore();
    const orgA = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const orgB = "ffffffff-ffff-4fff-8fff-ffffffffffff";
    for (const [id, email, name] of [
      [orgA, "owner@orga.dev", "Org A"],
      [orgB, "owner@orgb.dev", "Org B"],
    ] as const) {
      store.employers.set(id, {
        id,
        company_name: name,
        email,
        plan_tier: "pro_monthly",
        max_screenings: 999,
        screenings_used: 0,
        calendly_url: null,
      });
    }
    const cookieA = buildSessionCookieHeader({
      employerId: orgA,
      email: "owner@orga.dev",
      companyName: "Org A",
    });
    const cookieB = buildSessionCookieHeader({
      employerId: orgB,
      email: "owner@orgb.dev",
      companyName: "Org B",
    });

    await handleCreateJob(
      null,
      {
        title: "Org A Secret Pipeline",
        required_skills: ["Rust", "PostgreSQL"],
        description:
          "Build zero-trust distributed storage systems with multi-tenant boundaries.",
      },
      cookieA
    );

    const analyticsA = await handleAnalyticsOverview(null, cookieA);
    const analyticsB = await handleAnalyticsOverview(null, cookieB);
    assert.ok(analyticsA.recent_traces.length >= 1);
    assert.equal(analyticsB.recent_traces.length, 0);
    assert.equal(analyticsB.total_ai_tokens, 0);
  });
});
