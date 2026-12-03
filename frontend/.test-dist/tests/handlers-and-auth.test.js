"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const demo_data_1 = require("@/lib/server/demo-data");
const handlers_1 = require("@/lib/server/handlers");
const local_auth_1 = require("@/lib/server/local-auth");
const store_1 = require("@/lib/server/store");
function buildSessionCookieHeader(params) {
    var _a;
    const token = (0, local_auth_1.signLocalSessionToken)({
        employer_id: params.employerId,
        actor_user_id: params.employerId,
        email: params.email,
        company_name: params.companyName,
        role: (_a = params.role) !== null && _a !== void 0 ? _a : "owner",
    });
    return `${local_auth_1.LOCAL_SESSION_COOKIE}=${encodeURIComponent(token)}`;
}
(0, node_test_1.describe)("local authentication and full API handler lifecycle", () => {
    (0, node_test_1.beforeEach)(() => {
        (0, store_1.resetMemoryStore)();
    });
    (0, node_test_1.it)("verifies demo workspace health and enriched 3-role seed dataset", async () => {
        const health = await (0, handlers_1.handleHealth)();
        strict_1.default.equal(health.status, "ok");
        const demo = await (0, handlers_1.handleDemoWorkspace)();
        strict_1.default.equal(demo.jobs.length, 3);
        const totalApplicants = demo.jobs.reduce((sum, job) => sum + job.applicant_count, 0);
        strict_1.default.equal(totalApplicants, 14);
        const publicJobs = await (0, handlers_1.handleListPublicJobs)("Distributed", null);
        strict_1.default.equal(publicJobs.length, 1);
        strict_1.default.match(publicJobs[0].title, /Distributed Systems/);
    });
    (0, node_test_1.it)("hashes passwords with scrypt and validates signed HMAC cookie sessions", () => {
        const { salt, hash } = (0, local_auth_1.hashLocalPassword)("StrongPass123!");
        strict_1.default.equal((0, local_auth_1.verifyLocalPassword)("StrongPass123!", salt, hash), true);
        strict_1.default.equal((0, local_auth_1.verifyLocalPassword)("WrongPass!", salt, hash), false);
        const demoStore = (0, store_1.resetMemoryStore)();
        const demoAcc = demoStore.accounts.get(store_1.DEMO_ACCOUNT_EMAIL);
        strict_1.default.ok(demoAcc);
        strict_1.default.equal((0, local_auth_1.verifyLocalPassword)(store_1.DEMO_ACCOUNT_PASSWORD, demoAcc.password_salt, demoAcc.password_hash), true);
        const cookie = buildSessionCookieHeader({
            employerId: demoAcc.employer_id,
            email: demoAcc.email,
            companyName: demoAcc.company_name,
        });
        const employer = (0, local_auth_1.authenticateEmployerLocal)(null, cookie);
        strict_1.default.ok(employer);
        strict_1.default.equal(employer.id, demoAcc.employer_id);
        strict_1.default.equal((0, local_auth_1.authenticateEmployerLocal)(null, "invalid=cookie"), null);
    });
    (0, node_test_1.it)("runs complete employer workflow without Supabase: job creation, quota guard, leaderboard, CSV injection escape, notes, analytics & team", async () => {
        const employerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
        const store = (0, store_1.resetMemoryStore)();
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
        const polished = await (0, handlers_1.handlePolishJob)(null, {
            title: "Staff Platform Engineer",
            experience_level: "Senior",
            required_skills: ["Go", "PostgreSQL", "Kubernetes"],
            rough_bullets: "Build resilient multi-tenant storage and telemetry",
        }, cookie);
        strict_1.default.ok(polished.polished_description.length > 50);
        const createdJob = await (0, handlers_1.handleCreateJob)(null, {
            title: "Staff Platform Engineer",
            department: "Infrastructure",
            experience_level: "Senior",
            location: "Remote",
            required_skills: ["Python", "PostgreSQL", "FastAPI", "Docker"],
            description: "Own distributed telemetry ingestion pipelines, multi-tenant Postgres RLS boundaries, and low-latency API gateways.",
        }, cookie);
        strict_1.default.equal(createdJob.is_active, true);
        const jobsList = await (0, handlers_1.handleListEmployerJobs)(null, cookie);
        strict_1.default.equal(jobsList.length, 1);
        // Free Pilot allows only 1 active job at a time
        await strict_1.default.rejects(() => (0, handlers_1.handleCreateJob)(null, {
            title: "Second Active Job",
            required_skills: ["TypeScript"],
            description: "This should trigger a 402 plan quota enforcement error when Free Pilot already has one active pipeline.",
        }, cookie), (err) => err instanceof handlers_1.HttpError && err.status === 402);
        // Candidate applies with a valid PDF resume
        const pdfPayload = Buffer.from("%PDF-1.4\nstream\nBT (=MaliciousName Candidate built Python FastAPI PostgreSQL pgvector Docker distributed services with 6 years experience github.com/cand) Tj ET\nendstream\n%%EOF");
        const formData = new FormData();
        formData.set("file", new File([pdfPayload], "candidate-resume.pdf", {
            type: "application/pdf",
        }));
        formData.set("candidate_name", "=cmd('calc')");
        formData.set("candidate_email", "evil@example.com");
        const applied = await (0, handlers_1.handleApplyToJob)(createdJob.id, formData);
        strict_1.default.ok(applied.match_score > 0);
        // CSV export must neutralize spreadsheet formula prefixes
        const csv = await (0, handlers_1.handleExportCsv)(null, createdJob.id, cookie);
        strict_1.default.ok(csv.includes(`"'=cmd('calc')"`));
        const searchMatches = await (0, handlers_1.handleSemanticSearch)(null, createdJob.id, { query: "Python PostgreSQL Docker" }, cookie);
        strict_1.default.equal(searchMatches.length, 1);
        await (0, handlers_1.handleUpdateStage)(null, applied.application_id, "Shortlisted", cookie);
        const note = await (0, handlers_1.handleAddNote)(null, applied.application_id, "Strong systems fundamentals during review.", cookie);
        strict_1.default.equal(note.author_email, "founder@novascale.io");
        const notes = await (0, handlers_1.handleListNotes)(null, applied.application_id, cookie);
        strict_1.default.equal(notes.length, 1);
        const board = await (0, handlers_1.handleJobLeaderboard)(null, createdJob.id, cookie);
        strict_1.default.equal(board.candidates[0].stage, "Shortlisted");
        const analytics = await (0, handlers_1.handleAnalyticsOverview)(null, cookie);
        strict_1.default.equal(analytics.total_jobs, 1);
        strict_1.default.equal(analytics.total_applicants, 1);
        strict_1.default.ok(analytics.recent_traces.length >= 2);
        const billing = await (0, handlers_1.handleBillingStatus)(null, cookie);
        strict_1.default.equal(billing.screenings_used, 1);
        const member = await (0, handlers_1.handleInviteTeamMember)(null, { email: "reviewer@novascale.io", role: "reviewer" }, cookie);
        strict_1.default.equal((await (0, handlers_1.handleListTeamMembers)(null, cookie)).length, 1);
        await (0, handlers_1.handleRemoveTeamMember)(null, member.id, cookie);
        strict_1.default.equal((await (0, handlers_1.handleListTeamMembers)(null, cookie)).length, 0);
    });
    (0, node_test_1.it)("enforces job ownership isolation and runs 12-minute live assessment flow", async () => {
        const store = (0, store_1.resetMemoryStore)();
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
        await strict_1.default.rejects(() => (0, handlers_1.handleJobLeaderboard)(null, demo_data_1.DEMO_JOB_BACKEND_ID, attackerCookie), (err) => err instanceof handlers_1.HttpError && err.status === 403);
        const lobby = await (0, handlers_1.handleGetAssessment)(demo_data_1.DEMO_PENDING_ASSESSMENT_ID);
        strict_1.default.equal(lobby.status, "pending");
        strict_1.default.equal(lobby.questions.length, 0);
        const started = await (0, handlers_1.handleStartAssessment)(demo_data_1.DEMO_PENDING_ASSESSMENT_ID);
        strict_1.default.equal(started.status, "in_progress");
        strict_1.default.equal(started.questions.length, 3);
        strict_1.default.equal("expected_concepts" in started.questions[0], false);
        const telemetry = await (0, handlers_1.handleTelemetry)(demo_data_1.DEMO_PENDING_ASSESSMENT_ID, {
            tab_switches: 1,
            paste_burst_count: 0,
        });
        strict_1.default.equal(telemetry.tab_switches, 1);
        const execResult = await (0, handlers_1.handleRunCode)(demo_data_1.DEMO_PENDING_ASSESSMENT_ID, {
            language: "python",
            code: "def handle_backpressure(queue_depth: int) -> str:\n    return '429' if queue_depth > 1000 else '200'",
        });
        strict_1.default.equal(execResult.syntax_valid, true);
        const graded = await (0, handlers_1.handleSubmitAssessment)(demo_data_1.DEMO_PENDING_ASSESSMENT_ID, {
            answers: started.questions.map((q) => ({
                question_id: q.id,
                answer: "Use bounded async queues with circuit breakers, explicit 429 Retry-After headers, WAL durability, idempotency keys, and pgvector HNSW tuning.",
            })),
            tab_switches: 1,
            paste_burst_count: 0,
            sandbox_language: "python",
            sandbox_code: "def handle_backpressure(queue_depth: int) -> str:\n    return '429' if queue_depth > 1000 else '200'",
            sandbox_output: execResult.stdout,
        });
        strict_1.default.equal(graded.status, "graded");
        strict_1.default.ok(graded.technical_score >= 60);
        strict_1.default.ok(graded.final_score > 0);
        // Double submission is rejected
        await strict_1.default.rejects(() => (0, handlers_1.handleSubmitAssessment)(demo_data_1.DEMO_PENDING_ASSESSMENT_ID, {
            answers: [],
        }), (err) => err instanceof handlers_1.HttpError && err.status === 400);
    });
});
