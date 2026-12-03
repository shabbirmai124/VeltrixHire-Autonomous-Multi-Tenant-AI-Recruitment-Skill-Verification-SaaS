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
const url_1 = require("@/lib/url");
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
(0, node_test_1.describe)("enterprise features, security guards, and bug fixes", () => {
    (0, node_test_1.beforeEach)(() => {
        (0, store_1.resetMemoryStore)();
    });
    (0, node_test_1.it)("sanitizes external URLs and neutralizes CSV formula injection cells", () => {
        strict_1.default.equal((0, url_1.sanitizeExternalUrl)("https://cal.com/veltrix/intro"), "https://cal.com/veltrix/intro");
        strict_1.default.equal((0, url_1.sanitizeExternalUrl)("http://localhost:3000/test"), "http://localhost:3000/test");
        strict_1.default.equal((0, url_1.sanitizeExternalUrl)("javascript:alert(1)"), null);
        strict_1.default.equal((0, url_1.sanitizeExternalUrl)("data:text/html,<script>alert(1)</script>"), null);
        strict_1.default.equal((0, url_1.sanitizeExternalUrl)("vbscript:msgbox(1)"), null);
        strict_1.default.equal((0, url_1.sanitizeExternalUrl)("   "), null);
        strict_1.default.equal((0, url_1.escapeCsvCell)("=CMD('calc')"), `"'=CMD('calc')"`);
        strict_1.default.equal((0, url_1.escapeCsvCell)("+SUM(A1:A2)"), `"'${"+SUM(A1:A2)"}"`);
        strict_1.default.equal((0, url_1.escapeCsvCell)("-1+2"), `"'-1+2"`);
        strict_1.default.equal((0, url_1.escapeCsvCell)("@HYPERLINK(\"evil\")"), `"'@HYPERLINK(""evil"")"`);
        strict_1.default.equal((0, url_1.escapeCsvCell)("Normal Candidate"), `"Normal Candidate"`);
    });
    (0, node_test_1.it)("rejects unsafe URLs on job calendly_url, workspace settings, and candidate portfolio links", async () => {
        const employerId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
        const store = (0, store_1.resetMemoryStore)();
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
        await strict_1.default.rejects(() => (0, handlers_1.handleCreateJob)(null, {
            title: "Security Architect",
            required_skills: ["Rust", "PostgreSQL"],
            description: "Design zero-trust network boundaries and telemetry verification.",
            calendly_url: "javascript:alert(document.cookie)",
        }, cookie), (err) => err instanceof handlers_1.HttpError && err.status === 400);
        await strict_1.default.rejects(() => (0, handlers_1.handleUpdateTeamSettings)(null, { calendly_url: "data:text/html,<h1>phish</h1>" }, cookie), (err) => err instanceof handlers_1.HttpError && err.status === 400);
        const job = await (0, handlers_1.handleCreateJob)(null, {
            title: "Security Architect",
            required_skills: ["Rust", "PostgreSQL"],
            description: "Design zero-trust network boundaries and telemetry verification.",
            calendly_url: "https://cal.com/aegis/security",
        }, cookie);
        const pdfPayload = Buffer.from("%PDF-1.4\nstream\nBT (Jane Doe Rust PostgreSQL security architect 7 years) Tj ET\nendstream\n%%EOF");
        const badForm = new FormData();
        badForm.set("file", new File([pdfPayload], "resume.pdf", { type: "application/pdf" }));
        badForm.set("candidate_name", "Jane Doe");
        badForm.set("candidate_email", "jane@aegis.io");
        badForm.set("linkedin_github_url", "javascript:alert(1)");
        await strict_1.default.rejects(() => (0, handlers_1.handleApplyToJob)(job.id, badForm), (err) => err instanceof handlers_1.HttpError && err.status === 400);
    });
    (0, node_test_1.it)("supports configuring pass_threshold & assessment_minutes, updating jobs, and deleting pipelines cleanly", async () => {
        const employerId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
        const store = (0, store_1.resetMemoryStore)();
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
        const created = await (0, handlers_1.handleCreateJob)(null, {
            title: "ML Systems Engineer",
            department: "Core AI",
            experience_level: "Senior",
            location: "Remote",
            required_skills: ["Python", "PyTorch", "CUDA"],
            description: "Build high-throughput distributed inference services with deterministic latency budgets.",
            pass_threshold: 55,
            assessment_minutes: 20,
        }, cookie);
        strict_1.default.equal(created.pass_threshold, 55);
        strict_1.default.equal(created.assessment_minutes, 20);
        const publicJob = await (0, handlers_1.handleGetPublicJob)(created.id);
        strict_1.default.equal(publicJob.pass_threshold, 55);
        strict_1.default.equal(publicJob.assessment_minutes, 20);
        const pdfPayload = Buffer.from("%PDF-1.4\nstream\nBT (Alex Rivera Python PyTorch CUDA inference engineer 5 years experience) Tj ET\nendstream\n%%EOF");
        const formData = new FormData();
        formData.set("file", new File([pdfPayload], "alex.pdf", { type: "application/pdf" }));
        formData.set("candidate_name", "Alex Rivera");
        formData.set("candidate_email", "alex@helios.ai");
        const applied = await (0, handlers_1.handleApplyToJob)(created.id, formData);
        strict_1.default.equal(applied.qualified_for_assessment, true);
        const assessLobby = await (0, handlers_1.handleGetAssessment)(applied.application_id);
        strict_1.default.equal(assessLobby.time_limit_seconds, 20 * 60);
        const updated = await (0, handlers_1.handleUpdateJob)(null, created.id, {
            title: "Principal ML Systems Engineer",
            pass_threshold: 85,
            assessment_minutes: 15,
            is_active: false,
        }, cookie);
        strict_1.default.equal(updated.title, "Principal ML Systems Engineer");
        strict_1.default.equal(updated.pass_threshold, 85);
        strict_1.default.equal(updated.assessment_minutes, 15);
        strict_1.default.equal(updated.is_active, false);
        strict_1.default.equal(updated.applicant_count, 1);
        await (0, handlers_1.handleDeleteJob)(null, created.id, cookie);
        const jobsAfterDelete = await (0, handlers_1.handleListEmployerJobs)(null, cookie);
        strict_1.default.equal(jobsAfterDelete.length, 0);
        const publicJobs = await (0, handlers_1.handleListPublicJobs)("Principal ML", null);
        strict_1.default.equal(publicJobs.length, 0);
    });
    (0, node_test_1.it)("filters Talent Pool candidates, performs bulk stage updates, updates team roles, and records auditable CSV logs", async () => {
        var _a, _b, _c;
        const store = (0, store_1.resetMemoryStore)();
        const demoAccount = Array.from(store.accounts.values())[0];
        strict_1.default.ok(demoAccount);
        const cookie = buildSessionCookieHeader({
            employerId: demoAccount.employer_id,
            email: demoAccount.email,
            companyName: demoAccount.company_name,
            role: "owner",
        });
        const allCandidates = await (0, handlers_1.handleListCandidates)(null, {}, cookie);
        strict_1.default.equal(allCandidates.length, 14);
        const flaggedOnly = await (0, handlers_1.handleListCandidates)(null, { integrity: "flagged" }, cookie);
        strict_1.default.ok(flaggedOnly.length > 0);
        strict_1.default.ok(flaggedOnly.every((c) => c.tab_switches > 0 || c.paste_burst_count > 0 || c.overtime_flagged));
        const cleanHighScorers = await (0, handlers_1.handleListCandidates)(null, { integrity: "clean", min_score: 75 }, cookie);
        strict_1.default.ok(cleanHighScorers.length > 0);
        strict_1.default.ok(cleanHighScorers.every((c) => c.final_score >= 75 &&
            c.tab_switches === 0 &&
            c.paste_burst_count === 0 &&
            !c.overtime_flagged));
        const targetIds = cleanHighScorers.slice(0, 2).map((c) => c.id);
        const bulkRes = await (0, handlers_1.handleBulkUpdateStage)(null, { application_ids: targetIds, stage: "Shortlisted" }, cookie);
        strict_1.default.equal(bulkRes.updated_count, targetIds.length);
        strict_1.default.equal(bulkRes.stage, "Shortlisted");
        await strict_1.default.rejects(() => (0, handlers_1.handleBulkUpdateStage)(null, { application_ids: targetIds, stage: "InvalidStage" }, cookie), (err) => err instanceof handlers_1.HttpError && err.status === 400);
        const invited = await (0, handlers_1.handleInviteTeamMember)(null, { email: "vp-eng@demo.io", role: "reviewer" }, cookie);
        const updatedMember = await (0, handlers_1.handleUpdateTeamMemberRole)(null, invited.id, { role: "recruiter" }, cookie);
        strict_1.default.equal(updatedMember.role, "recruiter");
        await strict_1.default.rejects(() => (0, handlers_1.handleUpdateTeamMemberRole)(null, invited.id, { role: "superadmin" }, cookie), (err) => err instanceof handlers_1.HttpError && err.status === 400);
        const logs = await (0, handlers_1.handleListAuditLogs)(null, null, cookie);
        strict_1.default.ok(logs.some((l) => l.action === "candidate.bulk_stage_changed"));
        strict_1.default.ok(logs.some((l) => l.action === "team.role_updated"));
        const csv = await (0, handlers_1.handleExportAuditCsv)(null, cookie);
        strict_1.default.ok(csv.includes("Timestamp"));
        strict_1.default.ok(csv.includes("candidate.bulk_stage_changed"));
        const analytics = await (0, handlers_1.handleAnalyticsOverview)(null, cookie);
        strict_1.default.ok(((_a = analytics.clean_sessions_count) !== null && _a !== void 0 ? _a : 0) > 0);
        strict_1.default.ok(((_b = analytics.flagged_sessions_count) !== null && _b !== void 0 ? _b : 0) > 0);
        strict_1.default.equal((_c = analytics.job_breakdown) === null || _c === void 0 ? void 0 : _c.length, 3);
    });
    (0, node_test_1.it)("restores saved sandbox code and execution output when reloading an active assessment", async () => {
        await (0, handlers_1.handleStartAssessment)(demo_data_1.DEMO_PENDING_ASSESSMENT_ID);
        const codeSnippet = "def idempotency_key(req_id: str) -> str:\n    return f'vtx:{req_id}'\nprint(idempotency_key('abc123'))";
        const runRes = await (0, handlers_1.handleRunCode)(demo_data_1.DEMO_PENDING_ASSESSMENT_ID, {
            language: "python",
            code: codeSnippet,
        });
        strict_1.default.equal(runRes.syntax_valid, true);
        const reloaded = await (0, handlers_1.handleGetAssessment)(demo_data_1.DEMO_PENDING_ASSESSMENT_ID);
        strict_1.default.equal(reloaded.status, "in_progress");
        strict_1.default.equal(reloaded.sandbox_language, "python");
        strict_1.default.equal(reloaded.sandbox_code, codeSnippet);
        strict_1.default.ok(reloaded.sandbox_output && reloaded.sandbox_output.length > 0);
    });
});
