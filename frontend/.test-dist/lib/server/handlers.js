"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.toLeaderboardCandidate = exports.HttpError = void 0;
exports.handleHealth = handleHealth;
exports.handleDemoWorkspace = handleDemoWorkspace;
exports.handleDemoJob = handleDemoJob;
exports.handleListPublicJobs = handleListPublicJobs;
exports.handleGetPublicJob = handleGetPublicJob;
exports.handlePolishJob = handlePolishJob;
exports.handleListEmployerJobs = handleListEmployerJobs;
exports.handleCreateJob = handleCreateJob;
exports.handleUpdateJob = handleUpdateJob;
exports.handleDeleteJob = handleDeleteJob;
exports.handleJobLeaderboard = handleJobLeaderboard;
exports.handleListCandidates = handleListCandidates;
exports.handleSemanticSearch = handleSemanticSearch;
exports.handleExportCsv = handleExportCsv;
exports.handleApplyToJob = handleApplyToJob;
exports.handleResumeSignedUrl = handleResumeSignedUrl;
exports.handleUpdateStage = handleUpdateStage;
exports.handleBulkUpdateStage = handleBulkUpdateStage;
exports.handleListNotes = handleListNotes;
exports.handleAddNote = handleAddNote;
exports.handleGetAssessment = handleGetAssessment;
exports.handleStartAssessment = handleStartAssessment;
exports.handleTelemetry = handleTelemetry;
exports.handleRunCode = handleRunCode;
exports.handleSubmitAssessment = handleSubmitAssessment;
exports.handleAnalyticsOverview = handleAnalyticsOverview;
exports.handleBillingStatus = handleBillingStatus;
exports.handleBillingUpgradeRequest = handleBillingUpgradeRequest;
exports.handleGetTeamSettings = handleGetTeamSettings;
exports.handleUpdateTeamSettings = handleUpdateTeamSettings;
exports.handleListTeamMembers = handleListTeamMembers;
exports.handleInviteTeamMember = handleInviteTeamMember;
exports.handleUpdateTeamMemberRole = handleUpdateTeamMemberRole;
exports.handleRemoveTeamMember = handleRemoveTeamMember;
exports.handleListAuditLogs = handleListAuditLogs;
exports.handleExportAuditCsv = handleExportAuditCsv;
exports.mapErrorToResponse = mapErrorToResponse;
const node_crypto_1 = __importDefault(require("node:crypto"));
const ai_1 = require("@/lib/server/ai");
const demo_data_1 = require("@/lib/server/demo-data");
const email_1 = require("@/lib/server/email");
const health_1 = require("@/lib/server/health");
const local_auth_1 = require("@/lib/server/local-auth");
const pdf_1 = require("@/lib/server/pdf");
const sandbox_1 = require("@/lib/server/sandbox");
const store_1 = require("@/lib/server/store");
Object.defineProperty(exports, "toLeaderboardCandidate", { enumerable: true, get: function () { return store_1.toLeaderboardCandidate; } });
const supabase_backend_1 = require("@/lib/server/supabase-backend");
const vector_1 = require("@/lib/server/vector");
const url_1 = require("@/lib/url");
class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
exports.HttpError = HttpError;
const PASS_GATE_THRESHOLD = 70.0;
const ASSESSMENT_TIME_LIMIT_SECONDS = 720;
const ASSESSMENT_GRACE_SECONDS = 30;
const VALID_STAGES = new Set([
    "Applied",
    "Testing",
    "Completed",
    "Shortlisted",
    "Rejected",
]);
const VALID_MEMBER_ROLES = new Set([
    "recruiter",
    "reviewer",
]);
function normalizeSkills(skills) {
    const seen = new Set();
    const out = [];
    for (const raw of skills) {
        const s = String(raw).trim();
        if (s && !seen.has(s.toLowerCase())) {
            seen.add(s.toLowerCase());
            out.push(s.slice(0, 80));
        }
    }
    return out.slice(0, 30);
}
function clampPassThreshold(val, fallback = 70) {
    const num = Number(val);
    if (!Number.isFinite(num))
        return fallback;
    return Math.min(90, Math.max(50, Math.round(num)));
}
function clampAssessmentMinutes(val, fallback = 12) {
    const num = Number(val);
    if (!Number.isFinite(num))
        return fallback;
    return Math.min(30, Math.max(5, Math.round(num)));
}
function validateOptionalExternalUrl(raw, fieldLabel) {
    if (raw === null || raw === undefined)
        return null;
    const trimmed = String(raw).trim();
    if (!trimmed)
        return null;
    const safe = (0, url_1.sanitizeExternalUrl)(trimmed);
    if (!safe) {
        throw new HttpError(400, `${fieldLabel} must be a valid http(s) URL without active scripts.`);
    }
    return safe;
}
function sanitizeQuestions(questions) {
    return (questions || []).map((q) => ({
        id: Number(q.id),
        question: String(q.question),
    }));
}
function computeRemainingSeconds(startedAt, limitSeconds) {
    if (!startedAt)
        return limitSeconds;
    const elapsed = Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000);
    return Math.max(0, limitSeconds - elapsed);
}
function requireRole(employer, ...allowed) {
    if (!allowed.includes(employer.role)) {
        throw new HttpError(403, `Action requires one of roles ${JSON.stringify(allowed)}; your workspace role is '${employer.role}'.`);
    }
}
async function authenticateEmployer(authHeader, cookieHeader) {
    const supabase = (0, supabase_backend_1.getSupabaseAdminClient)();
    if (supabase) {
        const employer = await (0, supabase_backend_1.authenticateEmployerFromSupabase)(supabase, authHeader);
        return { supabase, employer };
    }
    const localEmployer = (0, local_auth_1.authenticateEmployerLocal)(authHeader, cookieHeader);
    if (!localEmployer) {
        throw new HttpError(401, "Authentication required. Sign in to access your employer workspace.");
    }
    return { supabase: null, employer: localEmployer };
}
function getOrCreateMemoryEmployer(employer) {
    const store = (0, store_1.getMemoryStore)();
    let emp = store.employers.get(employer.id);
    if (!emp) {
        emp = {
            id: employer.id,
            company_name: employer.company_name,
            email: employer.email,
            plan_tier: employer.plan_tier === "pro_monthly" ? "pro_monthly" : "free_pilot",
            max_screenings: employer.max_screenings,
            screenings_used: employer.screenings_used,
            calendly_url: employer.calendly_url,
        };
        store.employers.set(employer.id, emp);
    }
    return emp;
}
function recordMemoryTrace(params) {
    const store = (0, store_1.getMemoryStore)();
    const total = params.prompt_tokens + params.completion_tokens;
    const cost = (params.prompt_tokens * 0.075 + params.completion_tokens * 0.3) /
        1000000;
    store.traces.unshift({
        id: node_crypto_1.default.randomUUID(),
        operation: params.operation,
        model: params.model,
        prompt_tokens: params.prompt_tokens,
        completion_tokens: params.completion_tokens,
        total_tokens: total,
        estimated_cost_usd: Number(cost.toFixed(6)),
        latency_ms: params.latency_ms,
        status: "ok",
        created_at: new Date().toISOString(),
    });
    if (store.traces.length > 200) {
        store.traces.length = 200;
    }
}
function recordMemoryAudit(params) {
    var _a;
    const store = (0, store_1.getMemoryStore)();
    store.auditLogs.unshift({
        id: node_crypto_1.default.randomUUID(),
        employer_id: params.employer.id,
        actor_email: params.employer.actor_email,
        actor_role: params.employer.role,
        action: params.action,
        entity_type: params.entity_type,
        entity_id: (_a = params.entity_id) !== null && _a !== void 0 ? _a : null,
        summary: params.summary,
        created_at: new Date().toISOString(),
    });
    if (store.auditLogs.length > 500) {
        store.auditLogs.length = 500;
    }
}
async function recordSupabaseTrace(supabase, params) {
    var _a, _b;
    try {
        const total = params.prompt_tokens + params.completion_tokens;
        const cost = (params.prompt_tokens * 0.075 + params.completion_tokens * 0.3) /
            1000000;
        await supabase.from("ai_traces").insert({
            employer_id: params.employer_id,
            job_id: (_a = params.job_id) !== null && _a !== void 0 ? _a : null,
            application_id: (_b = params.application_id) !== null && _b !== void 0 ? _b : null,
            operation: params.operation,
            model: params.model,
            prompt_tokens: params.prompt_tokens,
            completion_tokens: params.completion_tokens,
            total_tokens: total,
            estimated_cost_usd: Number(cost.toFixed(6)),
            latency_ms: params.latency_ms,
            status: "ok",
        });
    }
    catch (_c) {
        // non-fatal telemetry
    }
}
async function requireSupabaseJobOwner(supabase, jobId, employerId) {
    const { data: job } = await supabase
        .from("jobs")
        .select("*")
        .eq("id", jobId)
        .maybeSingle();
    if (!job) {
        throw new HttpError(404, "Job not found.");
    }
    if (String(job.employer_id) !== employerId) {
        throw new HttpError(403, "You do not have permission to access this job.");
    }
    return job;
}
function isFlaggedCandidate(c) {
    return c.tab_switches > 0 || c.paste_burst_count > 0 || c.overtime_flagged;
}
async function handleHealth() {
    return (0, health_1.buildV1HealthPayload)();
}
async function handleDemoWorkspace() {
    return (0, demo_data_1.buildDemoWorkspace)();
}
async function handleDemoJob(jobId) {
    const workspace = (0, demo_data_1.buildDemoWorkspace)();
    const board = workspace.leaderboards[jobId];
    if (!board) {
        throw new HttpError(404, "Demo job not found.");
    }
    return board;
}
async function handleListPublicJobs(q, location) {
    const qLower = (q !== null && q !== void 0 ? q : "").trim().toLowerCase();
    const locLower = (location !== null && location !== void 0 ? location : "").trim().toLowerCase();
    const supabase = (0, supabase_backend_1.getSupabaseAdminClient)();
    let rows = [];
    if (supabase) {
        const { data } = await supabase
            .from("jobs")
            .select("id, company_name, title, department, experience_level, location, salary_range, employment_type, description, required_skills, is_active, created_at")
            .eq("is_active", true)
            .order("created_at", { ascending: false })
            .limit(50);
        rows = (data !== null && data !== void 0 ? data : []).map((r) => {
            var _a;
            return ({
                id: String(r.id),
                company_name: String(r.company_name),
                title: String(r.title),
                department: String(r.department),
                experience_level: String(r.experience_level),
                location: String(r.location),
                salary_range: (_a = r.salary_range) !== null && _a !== void 0 ? _a : null,
                employment_type: String(r.employment_type),
                description: String(r.description),
                required_skills: Array.isArray(r.required_skills)
                    ? r.required_skills
                    : [],
                pass_threshold: 70,
                assessment_minutes: 12,
                is_active: Boolean(r.is_active),
                created_at: String(r.created_at),
            });
        });
    }
    else {
        const store = (0, store_1.getMemoryStore)();
        rows = Array.from(store.jobs.values())
            .filter((j) => j.is_active)
            .sort((a, b) => b.created_at.localeCompare(a.created_at))
            .map((j) => {
            var _a, _b;
            return ({
                id: j.id,
                company_name: j.company_name,
                title: j.title,
                department: j.department,
                experience_level: j.experience_level,
                location: j.location,
                salary_range: j.salary_range,
                employment_type: j.employment_type,
                description: j.description,
                required_skills: j.required_skills,
                pass_threshold: (_a = j.pass_threshold) !== null && _a !== void 0 ? _a : 70,
                assessment_minutes: (_b = j.assessment_minutes) !== null && _b !== void 0 ? _b : 12,
                is_active: j.is_active,
                created_at: j.created_at,
            });
        });
    }
    return rows.filter((row) => {
        if (qLower) {
            const haystack = [
                row.title,
                row.company_name,
                row.description,
                row.required_skills.join(" "),
            ]
                .join(" ")
                .toLowerCase();
            if (!haystack.includes(qLower))
                return false;
        }
        if (locLower && !row.location.toLowerCase().includes(locLower)) {
            return false;
        }
        return true;
    });
}
async function handleGetPublicJob(jobId) {
    var _a, _b, _c;
    const supabase = (0, supabase_backend_1.getSupabaseAdminClient)();
    if (supabase) {
        const { data: row } = await supabase
            .from("jobs")
            .select("id, company_name, title, department, experience_level, location, salary_range, employment_type, description, required_skills, is_active, created_at")
            .eq("id", jobId)
            .eq("is_active", true)
            .maybeSingle();
        if (!row) {
            throw new HttpError(404, "This job posting was not found or is no longer accepting applications.");
        }
        return {
            id: String(row.id),
            company_name: String(row.company_name),
            title: String(row.title),
            department: String(row.department),
            experience_level: String(row.experience_level),
            location: String(row.location),
            salary_range: (_a = row.salary_range) !== null && _a !== void 0 ? _a : null,
            employment_type: String(row.employment_type),
            description: String(row.description),
            required_skills: Array.isArray(row.required_skills)
                ? row.required_skills
                : [],
            pass_threshold: 70,
            assessment_minutes: 12,
            is_active: Boolean(row.is_active),
            created_at: String(row.created_at),
        };
    }
    const store = (0, store_1.getMemoryStore)();
    const job = store.jobs.get(jobId);
    if (!job || !job.is_active) {
        throw new HttpError(404, "This job posting was not found or is no longer accepting applications.");
    }
    return {
        id: job.id,
        company_name: job.company_name,
        title: job.title,
        department: job.department,
        experience_level: job.experience_level,
        location: job.location,
        salary_range: job.salary_range,
        employment_type: job.employment_type,
        description: job.description,
        required_skills: job.required_skills,
        pass_threshold: (_b = job.pass_threshold) !== null && _b !== void 0 ? _b : 70,
        assessment_minutes: (_c = job.assessment_minutes) !== null && _c !== void 0 ? _c : 12,
        is_active: job.is_active,
        created_at: job.created_at,
    };
}
async function handlePolishJob(authHeader, body, cookieHeader) {
    var _a, _b, _c, _d;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    requireRole(employer, "owner", "recruiter");
    const title = ((_a = body.title) !== null && _a !== void 0 ? _a : "").trim();
    const roughBullets = ((_b = body.rough_bullets) !== null && _b !== void 0 ? _b : "").trim();
    if (title.length < 2 || roughBullets.length < 10) {
        throw new HttpError(400, "Provide a job title and at least 10 characters of rough notes.");
    }
    const { data, usage } = await (0, ai_1.polishJobDescription)({
        title,
        roughBullets,
        experienceLevel: (_c = body.experience_level) !== null && _c !== void 0 ? _c : "Mid-Senior",
        requiredSkills: normalizeSkills((_d = body.required_skills) !== null && _d !== void 0 ? _d : []),
    });
    if (supabase) {
        await recordSupabaseTrace(supabase, {
            employer_id: employer.id,
            operation: "job_polish",
            model: usage.model,
            prompt_tokens: usage.prompt_tokens,
            completion_tokens: usage.completion_tokens,
            latency_ms: usage.latency_ms,
        });
    }
    else {
        recordMemoryTrace(Object.assign({ operation: "job_polish" }, usage));
    }
    return {
        polished_description: data.polished_description,
        suggested_skills: data.suggested_skills,
        ai_latency_ms: usage.latency_ms,
    };
}
async function handleListEmployerJobs(authHeader, cookieHeader) {
    var _a, _b, _c;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    if (supabase) {
        const { data: jobRows } = await supabase
            .from("jobs")
            .select("id, employer_id, company_name, title, department, experience_level, location, salary_range, employment_type, calendly_url, description, required_skills, is_active, created_at")
            .eq("employer_id", employer.id)
            .order("created_at", { ascending: false });
        if (!jobRows || jobRows.length === 0)
            return [];
        const jobIds = jobRows.map((j) => String(j.id));
        const { data: appRows } = await supabase
            .from("applications")
            .select("job_id, match_score")
            .in("job_id", jobIds);
        const totalCounts = new Map();
        const qualifiedCounts = new Map();
        for (const app of appRows !== null && appRows !== void 0 ? appRows : []) {
            const jid = String(app.job_id);
            totalCounts.set(jid, ((_a = totalCounts.get(jid)) !== null && _a !== void 0 ? _a : 0) + 1);
            if (Number((_b = app.match_score) !== null && _b !== void 0 ? _b : 0) >= PASS_GATE_THRESHOLD) {
                qualifiedCounts.set(jid, ((_c = qualifiedCounts.get(jid)) !== null && _c !== void 0 ? _c : 0) + 1);
            }
        }
        return jobRows.map((row) => {
            var _a, _b, _c, _d;
            return ({
                id: String(row.id),
                employer_id: String(row.employer_id),
                company_name: String(row.company_name),
                title: String(row.title),
                department: String(row.department),
                experience_level: String(row.experience_level),
                location: String(row.location),
                salary_range: (_a = row.salary_range) !== null && _a !== void 0 ? _a : null,
                employment_type: String(row.employment_type),
                calendly_url: (0, url_1.sanitizeExternalUrl)((_b = row.calendly_url) !== null && _b !== void 0 ? _b : null),
                description: String(row.description),
                required_skills: Array.isArray(row.required_skills)
                    ? row.required_skills
                    : [],
                pass_threshold: 70,
                assessment_minutes: 12,
                is_active: Boolean(row.is_active),
                applicant_count: (_c = totalCounts.get(String(row.id))) !== null && _c !== void 0 ? _c : 0,
                qualified_count: (_d = qualifiedCounts.get(String(row.id))) !== null && _d !== void 0 ? _d : 0,
                created_at: String(row.created_at),
            });
        });
    }
    const store = (0, store_1.getMemoryStore)();
    const employerJobs = Array.from(store.jobs.values())
        .filter((j) => j.employer_id === employer.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const apps = Array.from(store.applications.values());
    return employerJobs.map((job) => {
        var _a, _b;
        const jobApps = apps.filter((a) => a.job_id === job.id);
        const thresh = (_a = job.pass_threshold) !== null && _a !== void 0 ? _a : PASS_GATE_THRESHOLD;
        return Object.assign(Object.assign({}, job), { pass_threshold: thresh, assessment_minutes: (_b = job.assessment_minutes) !== null && _b !== void 0 ? _b : 12, applicant_count: jobApps.length, qualified_count: jobApps.filter((a) => a.match_score >= thresh).length });
    });
}
async function handleCreateJob(authHeader, body, cookieHeader) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    requireRole(employer, "owner", "recruiter");
    const safeCalendly = validateOptionalExternalUrl(body.calendly_url, "Auto-booking calendar URL");
    const skills = normalizeSkills((_a = body.required_skills) !== null && _a !== void 0 ? _a : []);
    if (skills.length === 0) {
        throw new HttpError(400, "Provide at least one required technical skill.");
    }
    const title = ((_b = body.title) !== null && _b !== void 0 ? _b : "").trim();
    const description = ((_c = body.description) !== null && _c !== void 0 ? _c : "").trim();
    if (title.length < 2 || description.length < 30) {
        throw new HttpError(400, "Provide a job title and at least 30 characters of description.");
    }
    const passThreshold = clampPassThreshold(body.pass_threshold, 70);
    const assessmentMinutes = clampAssessmentMinutes(body.assessment_minutes, 12);
    const expLevel = ((_d = body.experience_level) !== null && _d !== void 0 ? _d : "Mid-Senior").trim() || "Mid-Senior";
    const department = ((_e = body.department) !== null && _e !== void 0 ? _e : "Engineering").trim() || "Engineering";
    const location = ((_f = body.location) !== null && _f !== void 0 ? _f : "Remote").trim() || "Remote";
    const employmentType = ((_g = body.employment_type) !== null && _g !== void 0 ? _g : "Full-time").trim() || "Full-time";
    const salaryRange = ((_h = body.salary_range) === null || _h === void 0 ? void 0 : _h.trim()) || null;
    if (supabase) {
        if (employer.plan_tier === "free_pilot") {
            const { data: activeJobs } = await supabase
                .from("jobs")
                .select("id")
                .eq("employer_id", employer.id)
                .eq("is_active", true);
            if (activeJobs && activeJobs.length >= 1) {
                throw new HttpError(402, "Free Pilot allows 1 active job post at a time. Upgrade to Veltrix Pro or pause an existing job to publish another.");
            }
        }
        const embedInput = `${title} (${expLevel})\nSkills: ${skills.join(", ")}\n${description}`;
        const { vector: jobEmbedding, usage } = await (0, ai_1.generateEmbedding)(embedInput, "RETRIEVAL_DOCUMENT");
        const { data: row, error } = await supabase
            .from("jobs")
            .insert({
            employer_id: employer.id,
            company_name: employer.company_name,
            title,
            department,
            experience_level: expLevel,
            location,
            salary_range: salaryRange,
            employment_type: employmentType,
            calendly_url: safeCalendly,
            description,
            required_skills: skills,
            job_embedding: jobEmbedding,
            is_active: true,
        })
            .select("*")
            .single();
        if (error || !row) {
            throw new HttpError(500, "Failed to create job.");
        }
        await recordSupabaseTrace(supabase, {
            employer_id: employer.id,
            job_id: String(row.id),
            operation: "job_embedding",
            model: usage.model,
            prompt_tokens: usage.prompt_tokens,
            completion_tokens: usage.completion_tokens,
            latency_ms: usage.latency_ms,
        });
        return {
            id: String(row.id),
            employer_id: String(row.employer_id),
            company_name: String(row.company_name),
            title: String(row.title),
            department: String(row.department),
            experience_level: String(row.experience_level),
            location: String(row.location),
            salary_range: (_j = row.salary_range) !== null && _j !== void 0 ? _j : null,
            employment_type: String(row.employment_type),
            calendly_url: (_k = row.calendly_url) !== null && _k !== void 0 ? _k : null,
            description: String(row.description),
            required_skills: Array.isArray(row.required_skills)
                ? row.required_skills
                : [],
            pass_threshold: passThreshold,
            assessment_minutes: assessmentMinutes,
            is_active: Boolean(row.is_active),
            applicant_count: 0,
            qualified_count: 0,
            created_at: String(row.created_at),
        };
    }
    // In-memory mode
    const store = (0, store_1.getMemoryStore)();
    getOrCreateMemoryEmployer(employer);
    if (employer.plan_tier === "free_pilot") {
        const activeCount = Array.from(store.jobs.values()).filter((j) => j.employer_id === employer.id && j.is_active).length;
        if (activeCount >= 1) {
            throw new HttpError(402, "Free Pilot allows 1 active job post at a time. Upgrade to Veltrix Pro or pause an existing job to publish another.");
        }
    }
    const embedInput = `${title} (${expLevel})\nSkills: ${skills.join(", ")}\n${description}`;
    const { vector: jobEmbedding, usage } = await (0, ai_1.generateEmbedding)(embedInput, "RETRIEVAL_DOCUMENT");
    const jobId = node_crypto_1.default.randomUUID();
    const createdAt = new Date().toISOString();
    const stored = {
        id: jobId,
        employer_id: employer.id,
        company_name: employer.company_name,
        title,
        department,
        experience_level: expLevel,
        location,
        salary_range: salaryRange,
        employment_type: employmentType,
        calendly_url: safeCalendly,
        description,
        required_skills: skills,
        pass_threshold: passThreshold,
        assessment_minutes: assessmentMinutes,
        is_active: true,
        applicant_count: 0,
        qualified_count: 0,
        created_at: createdAt,
        job_embedding: jobEmbedding,
    };
    store.jobs.set(jobId, stored);
    recordMemoryTrace(Object.assign({ operation: "job_embedding" }, usage));
    recordMemoryAudit({
        employer,
        action: "job.created",
        entity_type: "job",
        entity_id: jobId,
        summary: `Published role pipeline "${title}" (gate ${passThreshold}/100, ${assessmentMinutes}m window)`,
    });
    return {
        id: stored.id,
        employer_id: stored.employer_id,
        company_name: stored.company_name,
        title: stored.title,
        department: stored.department,
        experience_level: stored.experience_level,
        location: stored.location,
        salary_range: stored.salary_range,
        employment_type: stored.employment_type,
        calendly_url: stored.calendly_url,
        description: stored.description,
        required_skills: stored.required_skills,
        pass_threshold: stored.pass_threshold,
        assessment_minutes: stored.assessment_minutes,
        is_active: stored.is_active,
        applicant_count: 0,
        qualified_count: 0,
        created_at: stored.created_at,
    };
}
async function handleUpdateJob(authHeader, jobId, body, cookieHeader) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    requireRole(employer, "owner", "recruiter");
    const safeCalendly = body.calendly_url !== undefined
        ? validateOptionalExternalUrl(body.calendly_url, "Auto-booking calendar URL")
        : undefined;
    if (supabase) {
        const existing = await requireSupabaseJobOwner(supabase, jobId, employer.id);
        if (body.is_active === true &&
            !existing.is_active &&
            employer.plan_tier === "free_pilot") {
            const { data: activeJobs } = await supabase
                .from("jobs")
                .select("id")
                .eq("employer_id", employer.id)
                .eq("is_active", true)
                .neq("id", jobId);
            if (activeJobs && activeJobs.length >= 1) {
                throw new HttpError(402, "Free Pilot supports 1 active job at a time. Pause another job or upgrade to Veltrix Pro.");
            }
        }
        const updates = {};
        if (body.is_active !== undefined)
            updates.is_active = body.is_active;
        if (body.title !== undefined) {
            const t = body.title.trim();
            if (t.length < 2)
                throw new HttpError(400, "Job title is too short.");
            updates.title = t;
        }
        if (body.department !== undefined)
            updates.department = body.department.trim() || "Engineering";
        if (body.experience_level !== undefined)
            updates.experience_level = body.experience_level.trim() || "Mid-Senior";
        if (body.location !== undefined)
            updates.location = body.location.trim() || "Remote";
        if (body.employment_type !== undefined)
            updates.employment_type = body.employment_type.trim() || "Full-time";
        if (body.salary_range !== undefined)
            updates.salary_range = ((_a = body.salary_range) === null || _a === void 0 ? void 0 : _a.trim()) || null;
        if (safeCalendly !== undefined)
            updates.calendly_url = safeCalendly;
        if (body.description !== undefined) {
            const d = body.description.trim();
            if (d.length < 30) {
                throw new HttpError(400, "Job description must be at least 30 characters.");
            }
            updates.description = d;
        }
        if (body.required_skills !== undefined) {
            const sk = normalizeSkills(body.required_skills);
            if (sk.length === 0) {
                throw new HttpError(400, "Provide at least one required skill.");
            }
            updates.required_skills = sk;
        }
        if (updates.title !== undefined ||
            updates.description !== undefined ||
            updates.required_skills !== undefined) {
            const nextTitle = String((_b = updates.title) !== null && _b !== void 0 ? _b : existing.title);
            const nextLevel = String((_c = updates.experience_level) !== null && _c !== void 0 ? _c : existing.experience_level);
            const nextSkills = ((_e = (_d = updates.required_skills) !== null && _d !== void 0 ? _d : existing.required_skills) !== null && _e !== void 0 ? _e : []);
            const nextDesc = String((_f = updates.description) !== null && _f !== void 0 ? _f : existing.description);
            const embedRes = await (0, ai_1.generateEmbedding)(`${nextTitle} (${nextLevel})\nSkills: ${nextSkills.join(", ")}\n${nextDesc}`, "RETRIEVAL_DOCUMENT");
            updates.job_embedding = embedRes.vector;
        }
        let updated = existing;
        if (Object.keys(updates).length > 0) {
            const { data } = await supabase
                .from("jobs")
                .update(updates)
                .eq("id", jobId)
                .select("*")
                .single();
            if (data)
                updated = data;
        }
        return {
            id: String(updated.id),
            employer_id: String(updated.employer_id),
            company_name: String(updated.company_name),
            title: String(updated.title),
            department: String(updated.department),
            experience_level: String(updated.experience_level),
            location: String(updated.location),
            salary_range: (_g = updated.salary_range) !== null && _g !== void 0 ? _g : null,
            employment_type: String(updated.employment_type),
            calendly_url: (_h = updated.calendly_url) !== null && _h !== void 0 ? _h : null,
            description: String(updated.description),
            required_skills: Array.isArray(updated.required_skills)
                ? updated.required_skills
                : [],
            pass_threshold: clampPassThreshold(body.pass_threshold, 70),
            assessment_minutes: clampAssessmentMinutes(body.assessment_minutes, 12),
            is_active: Boolean(updated.is_active),
            applicant_count: 0,
            qualified_count: 0,
            created_at: String(updated.created_at),
        };
    }
    // In-memory mode
    const store = (0, store_1.getMemoryStore)();
    const job = store.jobs.get(jobId);
    if (!job)
        throw new HttpError(404, "Job not found.");
    if (job.employer_id !== employer.id) {
        throw new HttpError(403, "You do not have permission to access this job.");
    }
    if (body.is_active === true &&
        !job.is_active &&
        employer.plan_tier === "free_pilot") {
        const activeOthers = Array.from(store.jobs.values()).filter((j) => j.employer_id === employer.id && j.is_active && j.id !== jobId);
        if (activeOthers.length >= 1) {
            throw new HttpError(402, "Free Pilot supports 1 active job at a time. Pause another job or upgrade to Veltrix Pro.");
        }
    }
    let reembed = false;
    if (body.is_active !== undefined)
        job.is_active = Boolean(body.is_active);
    if (body.title !== undefined) {
        const t = body.title.trim();
        if (t.length < 2)
            throw new HttpError(400, "Job title is too short.");
        job.title = t;
        reembed = true;
    }
    if (body.department !== undefined) {
        job.department = body.department.trim() || "Engineering";
    }
    if (body.experience_level !== undefined) {
        job.experience_level = body.experience_level.trim() || "Mid-Senior";
        reembed = true;
    }
    if (body.location !== undefined) {
        job.location = body.location.trim() || "Remote";
    }
    if (body.employment_type !== undefined) {
        job.employment_type = body.employment_type.trim() || "Full-time";
    }
    if (body.salary_range !== undefined) {
        job.salary_range = ((_j = body.salary_range) === null || _j === void 0 ? void 0 : _j.trim()) || null;
    }
    if (safeCalendly !== undefined) {
        job.calendly_url = safeCalendly;
    }
    if (body.description !== undefined) {
        const d = body.description.trim();
        if (d.length < 30) {
            throw new HttpError(400, "Job description must be at least 30 characters.");
        }
        job.description = d;
        reembed = true;
    }
    if (body.required_skills !== undefined) {
        const sk = normalizeSkills(body.required_skills);
        if (sk.length === 0) {
            throw new HttpError(400, "Provide at least one required skill.");
        }
        job.required_skills = sk;
        reembed = true;
    }
    if (body.pass_threshold !== undefined) {
        job.pass_threshold = clampPassThreshold(body.pass_threshold, (_k = job.pass_threshold) !== null && _k !== void 0 ? _k : 70);
    }
    if (body.assessment_minutes !== undefined) {
        job.assessment_minutes = clampAssessmentMinutes(body.assessment_minutes, (_l = job.assessment_minutes) !== null && _l !== void 0 ? _l : 12);
    }
    if (reembed) {
        const embedRes = await (0, ai_1.generateEmbedding)(`${job.title} (${job.experience_level})\nSkills: ${job.required_skills.join(", ")}\n${job.description}`, "RETRIEVAL_DOCUMENT");
        job.job_embedding = embedRes.vector;
        recordMemoryTrace(Object.assign({ operation: "job_embedding" }, embedRes.usage));
    }
    recordMemoryAudit({
        employer,
        action: "job.updated",
        entity_type: "job",
        entity_id: jobId,
        summary: `Updated role configuration for "${job.title}"`,
    });
    const jobApps = Array.from(store.applications.values()).filter((a) => a.job_id === job.id);
    const thresh = (_m = job.pass_threshold) !== null && _m !== void 0 ? _m : PASS_GATE_THRESHOLD;
    return {
        id: job.id,
        employer_id: job.employer_id,
        company_name: job.company_name,
        title: job.title,
        department: job.department,
        experience_level: job.experience_level,
        location: job.location,
        salary_range: job.salary_range,
        employment_type: job.employment_type,
        calendly_url: job.calendly_url,
        description: job.description,
        required_skills: job.required_skills,
        pass_threshold: thresh,
        assessment_minutes: (_o = job.assessment_minutes) !== null && _o !== void 0 ? _o : 12,
        is_active: job.is_active,
        applicant_count: jobApps.length,
        qualified_count: jobApps.filter((a) => a.match_score >= thresh).length,
        created_at: job.created_at,
    };
}
async function handleDeleteJob(authHeader, jobId, cookieHeader) {
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    requireRole(employer, "owner", "recruiter");
    if (supabase) {
        await requireSupabaseJobOwner(supabase, jobId, employer.id);
        const { error } = await supabase.from("jobs").delete().eq("id", jobId);
        if (error) {
            throw new HttpError(500, "Could not delete job pipeline.");
        }
        return;
    }
    const store = (0, store_1.getMemoryStore)();
    const job = store.jobs.get(jobId);
    if (!job)
        throw new HttpError(404, "Job not found.");
    if (job.employer_id !== employer.id) {
        throw new HttpError(403, "You do not have permission to delete this job.");
    }
    const title = job.title;
    store.jobs.delete(jobId);
    for (const [appId, app] of Array.from(store.applications.entries())) {
        if (app.job_id === jobId) {
            store.applications.delete(appId);
            store.assessments.delete(appId);
            store.notes.delete(appId);
        }
    }
    recordMemoryAudit({
        employer,
        action: "job.deleted",
        entity_type: "job",
        entity_id: jobId,
        summary: `Deleted role pipeline "${title}" and associated candidate records`,
    });
}
async function handleJobLeaderboard(authHeader, jobId, cookieHeader) {
    var _a;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    if (supabase) {
        const job = await requireSupabaseJobOwner(supabase, jobId, employer.id);
        const { data: appRows } = await supabase
            .from("applications")
            .select("id, candidate_name, candidate_email, linkedin_github_url, years_of_experience, strongest_project, education, extracted_skills, semantic_similarity, rubric_score, match_score, technical_score, final_score, matched_strengths, missing_gaps, ai_reasoning_summary, ai_latency_ms, stage, resume_storage_path, created_at")
            .eq("job_id", jobId)
            .order("final_score", { ascending: false });
        const apps = appRows !== null && appRows !== void 0 ? appRows : [];
        const appIds = apps.map((a) => String(a.id));
        const assessMap = new Map();
        if (appIds.length > 0) {
            const { data: assessRows } = await supabase
                .from("assessments")
                .select("application_id, questions, answers, question_evaluations, tab_switches, paste_burst_count, overtime_flagged, time_taken_seconds, grading_feedback, status")
                .in("application_id", appIds);
            for (const row of assessRows !== null && assessRows !== void 0 ? assessRows : []) {
                assessMap.set(String(row.application_id), row);
            }
        }
        const candidates = apps.map((app) => {
            var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v, _w, _x;
            const appId = String(app.id);
            const assess = assessMap.get(appId);
            const qEvals = [];
            if (assess) {
                const qList = (_a = assess.questions) !== null && _a !== void 0 ? _a : [];
                const aList = (_b = assess.answers) !== null && _b !== void 0 ? _b : [];
                const eList = (_c = assess.question_evaluations) !== null && _c !== void 0 ? _c : [];
                const qById = new Map(qList.map((q) => { var _a, _b; return [Number((_a = q.id) !== null && _a !== void 0 ? _a : 0), String((_b = q.question) !== null && _b !== void 0 ? _b : "")]; }));
                const aById = new Map(aList.map((a) => { var _a, _b; return [Number((_a = a.question_id) !== null && _a !== void 0 ? _a : 0), String((_b = a.answer) !== null && _b !== void 0 ? _b : "")]; }));
                for (const ev of eList) {
                    const qid = Number((_d = ev.question_id) !== null && _d !== void 0 ? _d : 0);
                    qEvals.push({
                        question_id: qid,
                        question: (_e = qById.get(qid)) !== null && _e !== void 0 ? _e : `Question ${qid}`,
                        answer: (_f = aById.get(qid)) !== null && _f !== void 0 ? _f : "",
                        score: Number((_g = ev.score) !== null && _g !== void 0 ? _g : 0),
                        critique: String((_h = ev.critique) !== null && _h !== void 0 ? _h : ""),
                    });
                }
            }
            return {
                id: appId,
                candidate_name: String(app.candidate_name),
                candidate_email: String(app.candidate_email),
                linkedin_github_url: (0, url_1.sanitizeExternalUrl)((_j = app.linkedin_github_url) !== null && _j !== void 0 ? _j : null),
                years_of_experience: Number((_k = app.years_of_experience) !== null && _k !== void 0 ? _k : 0),
                strongest_project: (_l = app.strongest_project) !== null && _l !== void 0 ? _l : null,
                education: (_m = app.education) !== null && _m !== void 0 ? _m : null,
                extracted_skills: Array.isArray(app.extracted_skills)
                    ? app.extracted_skills
                    : [],
                semantic_similarity: Number((_o = app.semantic_similarity) !== null && _o !== void 0 ? _o : 0),
                rubric_score: Number((_p = app.rubric_score) !== null && _p !== void 0 ? _p : 0),
                match_score: Number((_q = app.match_score) !== null && _q !== void 0 ? _q : 0),
                technical_score: Number((_r = app.technical_score) !== null && _r !== void 0 ? _r : 0),
                final_score: Number((_s = app.final_score) !== null && _s !== void 0 ? _s : 0),
                matched_strengths: Array.isArray(app.matched_strengths)
                    ? app.matched_strengths
                    : [],
                missing_gaps: Array.isArray(app.missing_gaps)
                    ? app.missing_gaps
                    : [],
                ai_reasoning_summary: (_t = app.ai_reasoning_summary) !== null && _t !== void 0 ? _t : null,
                ai_latency_ms: Number((_u = app.ai_latency_ms) !== null && _u !== void 0 ? _u : 0),
                stage: app.stage,
                has_resume_pdf: Boolean(app.resume_storage_path),
                assessment_status: assess ? String(assess.status) : null,
                tab_switches: assess ? Number((_v = assess.tab_switches) !== null && _v !== void 0 ? _v : 0) : 0,
                paste_burst_count: assess ? Number((_w = assess.paste_burst_count) !== null && _w !== void 0 ? _w : 0) : 0,
                overtime_flagged: assess ? Boolean(assess.overtime_flagged) : false,
                time_taken_seconds: assess && assess.time_taken_seconds != null
                    ? Number(assess.time_taken_seconds)
                    : null,
                grading_feedback: assess
                    ? ((_x = assess.grading_feedback) !== null && _x !== void 0 ? _x : null)
                    : null,
                question_evaluations: qEvals,
                created_at: String(app.created_at),
            };
        });
        const passedGate = candidates.filter((c) => c.match_score >= PASS_GATE_THRESHOLD).length;
        const completedVer = candidates.filter((c) => c.assessment_status === "graded").length;
        const shortlisted = candidates.filter((c) => c.stage === "Shortlisted").length;
        const avgFinal = candidates.length > 0
            ? Number((candidates.reduce((s, c) => s + c.final_score, 0) /
                candidates.length).toFixed(1))
            : 0;
        return {
            job_id: String(job.id),
            job_title: String(job.title),
            company_name: String(job.company_name),
            summary: {
                total_applied: candidates.length,
                passed_cv_gate: passedGate,
                completed_verification: completedVer,
                shortlisted_count: shortlisted,
                avg_final_score: avgFinal,
            },
            candidates,
        };
    }
    // In-memory mode
    const store = (0, store_1.getMemoryStore)();
    const job = store.jobs.get(jobId);
    if (!job)
        throw new HttpError(404, "Job not found.");
    if (job.employer_id !== employer.id) {
        throw new HttpError(403, "You do not have permission to access this job.");
    }
    const candidates = Array.from(store.applications.values())
        .filter((a) => a.job_id === jobId)
        .map((app) => {
        const candidate = (0, store_1.toLeaderboardCandidate)(app, store.assessments.get(app.id));
        candidate.linkedin_github_url = (0, url_1.sanitizeExternalUrl)(candidate.linkedin_github_url);
        return candidate;
    })
        .sort((a, b) => b.final_score - a.final_score);
    const thresh = (_a = job.pass_threshold) !== null && _a !== void 0 ? _a : PASS_GATE_THRESHOLD;
    const passedGate = candidates.filter((c) => c.match_score >= thresh).length;
    const completedVer = candidates.filter((c) => c.assessment_status === "graded").length;
    const shortlisted = candidates.filter((c) => c.stage === "Shortlisted").length;
    const avgFinal = candidates.length > 0
        ? Number((candidates.reduce((s, c) => s + c.final_score, 0) /
            candidates.length).toFixed(1))
        : 0;
    return {
        job_id: job.id,
        job_title: job.title,
        company_name: job.company_name,
        summary: {
            total_applied: candidates.length,
            passed_cv_gate: passedGate,
            completed_verification: completedVer,
            shortlisted_count: shortlisted,
            avg_final_score: avgFinal,
        },
        candidates,
    };
}
async function handleListCandidates(authHeader, filters, cookieHeader) {
    var _a, _b, _c, _d, _e;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    const qLower = ((_a = filters.q) !== null && _a !== void 0 ? _a : "").trim().toLowerCase();
    const jobFilter = ((_b = filters.job_id) !== null && _b !== void 0 ? _b : "").trim();
    const stageFilter = ((_c = filters.stage) !== null && _c !== void 0 ? _c : "").trim();
    const minScore = Number((_d = filters.min_score) !== null && _d !== void 0 ? _d : 0);
    const integrity = ((_e = filters.integrity) !== null && _e !== void 0 ? _e : "all").trim().toLowerCase();
    let pool = [];
    if (supabase) {
        const jobs = await handleListEmployerJobs(authHeader, cookieHeader);
        const filteredJobs = jobFilter
            ? jobs.filter((j) => j.id === jobFilter)
            : jobs;
        const boards = await Promise.all(filteredJobs.map((j) => handleJobLeaderboard(authHeader, j.id, cookieHeader)));
        for (const board of boards) {
            for (const cand of board.candidates) {
                pool.push(Object.assign(Object.assign({}, cand), { job_id: board.job_id, job_title: board.job_title }));
            }
        }
    }
    else {
        const store = (0, store_1.getMemoryStore)();
        const jobMap = new Map(Array.from(store.jobs.values())
            .filter((j) => j.employer_id === employer.id)
            .map((j) => [j.id, j]));
        for (const app of store.applications.values()) {
            const job = jobMap.get(app.job_id);
            if (!job)
                continue;
            if (jobFilter && job.id !== jobFilter)
                continue;
            const cand = (0, store_1.toLeaderboardCandidate)(app, store.assessments.get(app.id));
            cand.linkedin_github_url = (0, url_1.sanitizeExternalUrl)(cand.linkedin_github_url);
            pool.push(Object.assign(Object.assign({}, cand), { job_id: job.id, job_title: job.title }));
        }
    }
    pool = pool.filter((c) => {
        var _a;
        if (stageFilter && c.stage !== stageFilter)
            return false;
        if (Number.isFinite(minScore) && minScore > 0 && c.final_score < minScore) {
            return false;
        }
        const flagged = isFlaggedCandidate(c);
        if (integrity === "flagged" && !flagged)
            return false;
        if (integrity === "clean" && flagged)
            return false;
        if (qLower) {
            const haystack = [
                c.candidate_name,
                c.candidate_email,
                c.job_title,
                (_a = c.strongest_project) !== null && _a !== void 0 ? _a : "",
                c.extracted_skills.join(" "),
            ]
                .join(" ")
                .toLowerCase();
            if (!haystack.includes(qLower))
                return false;
        }
        return true;
    });
    pool.sort((a, b) => b.final_score - a.final_score);
    return pool;
}
async function handleSemanticSearch(authHeader, jobId, body, cookieHeader) {
    var _a, _b;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    const query = ((_a = body.query) !== null && _a !== void 0 ? _a : "").trim();
    if (query.length < 3) {
        throw new HttpError(400, "Query must be at least 3 characters.");
    }
    const limit = Math.min(50, Math.max(1, Number((_b = body.limit) !== null && _b !== void 0 ? _b : 10)));
    if (supabase) {
        await requireSupabaseJobOwner(supabase, jobId, employer.id);
        const { vector: queryVec, usage } = await (0, ai_1.generateEmbedding)(query, "RETRIEVAL_QUERY");
        await recordSupabaseTrace(supabase, {
            employer_id: employer.id,
            job_id: jobId,
            operation: "semantic_search",
            model: usage.model,
            prompt_tokens: usage.prompt_tokens,
            completion_tokens: usage.completion_tokens,
            latency_ms: usage.latency_ms,
        });
        const { data: appRows } = await supabase
            .from("applications")
            .select("id, candidate_name, candidate_email, stage, resume_embedding, match_score, technical_score, final_score")
            .eq("job_id", jobId);
        const matches = (appRows !== null && appRows !== void 0 ? appRows : []).map((row) => {
            var _a, _b, _c;
            const emb = (0, vector_1.parsePgvector)(row.resume_embedding);
            const sim = emb
                ? Number((Math.max(0, (0, vector_1.cosineSimilarity)(queryVec, emb)) * 100).toFixed(1))
                : 0;
            return {
                application_id: String(row.id),
                candidate_name: String(row.candidate_name),
                candidate_email: String(row.candidate_email),
                stage: row.stage,
                query_similarity: sim,
                match_score: Number((_a = row.match_score) !== null && _a !== void 0 ? _a : 0),
                technical_score: Number((_b = row.technical_score) !== null && _b !== void 0 ? _b : 0),
                final_score: Number((_c = row.final_score) !== null && _c !== void 0 ? _c : 0),
            };
        });
        matches.sort((a, b) => b.query_similarity - a.query_similarity || b.final_score - a.final_score);
        return matches.slice(0, limit);
    }
    // In-memory mode
    const store = (0, store_1.getMemoryStore)();
    const job = store.jobs.get(jobId);
    if (!job)
        throw new HttpError(404, "Job not found.");
    if (job.employer_id !== employer.id) {
        throw new HttpError(403, "You do not have permission to access this job.");
    }
    const { vector: queryVec, usage } = await (0, ai_1.generateEmbedding)(query, "RETRIEVAL_QUERY");
    recordMemoryTrace(Object.assign({ operation: "semantic_search" }, usage));
    const matches = Array.from(store.applications.values())
        .filter((a) => a.job_id === jobId)
        .map((app) => {
        const sim = Number((Math.max(0, (0, vector_1.cosineSimilarity)(queryVec, app.resume_embedding)) * 100).toFixed(1));
        return {
            application_id: app.id,
            candidate_name: app.candidate_name,
            candidate_email: app.candidate_email,
            stage: app.stage,
            query_similarity: sim,
            match_score: app.match_score,
            technical_score: app.technical_score,
            final_score: app.final_score,
        };
    });
    matches.sort((a, b) => b.query_similarity - a.query_similarity || b.final_score - a.final_score);
    return matches.slice(0, limit);
}
async function handleExportCsv(authHeader, jobId, cookieHeader) {
    const board = await handleJobLeaderboard(authHeader, jobId, cookieHeader);
    const header = [
        "Candidate Name",
        "Email",
        "Stage",
        "Final Score",
        "CV Match Score",
        "Live Technical Score",
        "Semantic Similarity %",
        "Years Experience",
        "Tab Switches",
        "Paste Bursts",
        "Overtime Flagged",
        "Core Skills",
    ]
        .map(url_1.escapeCsvCell)
        .join(",");
    const rows = board.candidates.map((c) => [
        c.candidate_name,
        c.candidate_email,
        c.stage,
        c.final_score,
        c.match_score,
        c.technical_score,
        c.semantic_similarity,
        c.years_of_experience,
        c.tab_switches,
        c.paste_burst_count,
        c.overtime_flagged,
        c.extracted_skills.join(", "),
    ]
        .map(url_1.escapeCsvCell)
        .join(","));
    return [header, ...rows].join("\n");
}
async function handleApplyToJob(jobId, formData) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j;
    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
        throw new HttpError(400, "Please upload your PDF or DOCX resume.");
    }
    const candidateName = String((_a = formData.get("candidate_name")) !== null && _a !== void 0 ? _a : "").slice(0, 120);
    const candidateEmail = String((_b = formData.get("candidate_email")) !== null && _b !== void 0 ? _b : "").slice(0, 254);
    const linkedinRaw = String((_c = formData.get("linkedin_github_url")) !== null && _c !== void 0 ? _c : "");
    const safeLinkedin = validateOptionalExternalUrl(linkedinRaw, "LinkedIn / GitHub URL");
    const fileBytes = Buffer.from(await fileEntry.arrayBuffer());
    let extracted;
    try {
        extracted = (0, pdf_1.extractResumeDocument)(fileEntry.name, fileEntry.type, fileBytes);
    }
    catch (err) {
        if (err instanceof pdf_1.ResumeValidationError) {
            throw new HttpError(err.status, err.message);
        }
        throw err;
    }
    const supabase = (0, supabase_backend_1.getSupabaseAdminClient)();
    const cfg = (0, supabase_backend_1.getSupabaseServerConfig)();
    if (supabase && cfg) {
        const { data: job } = await supabase
            .from("jobs")
            .select("*")
            .eq("id", jobId)
            .maybeSingle();
        if (!job || !job.is_active) {
            throw new HttpError(404, "Job not found or currently paused.");
        }
        const { data: empRow } = await supabase
            .from("employers")
            .select("id, company_name, plan_tier, screenings_used, max_screenings")
            .eq("id", job.employer_id)
            .maybeSingle();
        if (!empRow) {
            throw new HttpError(404, "Employer workspace not found.");
        }
        const screeningsUsed = Number((_d = empRow.screenings_used) !== null && _d !== void 0 ? _d : 0);
        const maxScreenings = Number((_e = empRow.max_screenings) !== null && _e !== void 0 ? _e : 15);
        if (empRow.plan_tier === "free_pilot" && screeningsUsed >= maxScreenings) {
            throw new HttpError(402, "This employer's Free Pilot screening quota (15 candidates) has been reached. The employer must upgrade to Veltrix Pro to accept additional screenings.");
        }
        const normalizedFormEmail = candidateEmail.trim().toLowerCase();
        if (normalizedFormEmail) {
            const { data: dup } = await supabase
                .from("applications")
                .select("id")
                .eq("job_id", jobId)
                .eq("candidate_email", normalizedFormEmail)
                .maybeSingle();
            if (dup) {
                throw new HttpError(409, "An application with this email has already been submitted for this role.");
            }
        }
        const evalRes = await (0, ai_1.evaluateResume)({
            resumeText: extracted.rawText,
            jobTitle: String(job.title),
            jobDescription: String(job.description),
            requiredSkills: (_f = job.required_skills) !== null && _f !== void 0 ? _f : [],
        });
        const resolvedEmail = normalizedFormEmail || evalRes.data.email.trim().toLowerCase();
        if (!resolvedEmail || !resolvedEmail.includes("@")) {
            throw new HttpError(400, "Please enter your email address in the application form.");
        }
        if (!normalizedFormEmail) {
            const { data: dup2 } = await supabase
                .from("applications")
                .select("id")
                .eq("job_id", jobId)
                .eq("candidate_email", resolvedEmail)
                .maybeSingle();
            if (dup2) {
                throw new HttpError(409, "An application with this email has already been submitted for this role.");
            }
        }
        const resolvedName = candidateName.trim() || evalRes.data.full_name.trim() || "Candidate";
        const embedRes = await (0, ai_1.generateEmbedding)(extracted.rawText, "RETRIEVAL_DOCUMENT");
        const jobVec = (0, vector_1.parsePgvector)(job.job_embedding);
        const cosSim = jobVec ? (0, vector_1.cosineSimilarity)(jobVec, embedRes.vector) : 0;
        const { similarityPct, hybridMatchScore } = (0, vector_1.computeHybridMatchScore)(evalRes.data.rubric_score, cosSim);
        const storagePath = `${jobId}/${node_crypto_1.default.randomUUID()}.${extracted.fileExt}`;
        await supabase.storage
            .from(cfg.bucket)
            .upload(storagePath, fileBytes, {
            contentType: extracted.canonicalMime,
            upsert: false,
        });
        const qualified = hybridMatchScore >= PASS_GATE_THRESHOLD;
        const stage = qualified ? "Testing" : "Applied";
        let totalLatency = evalRes.usage.latency_ms + embedRes.usage.latency_ms;
        let questions = [];
        let qUsage = evalRes.usage;
        if (qualified) {
            const qRes = await (0, ai_1.generateAssessmentQuestions)({
                jobTitle: String(job.title),
                requiredSkills: (_g = job.required_skills) !== null && _g !== void 0 ? _g : [],
                strongestProject: evalRes.data.strongest_project,
                resumeText: extracted.rawText,
            });
            questions = qRes.questions;
            qUsage = qRes.usage;
            totalLatency += qRes.usage.latency_ms;
        }
        const { data: appRow, error: insErr } = await supabase
            .from("applications")
            .insert({
            job_id: jobId,
            candidate_name: resolvedName,
            candidate_email: resolvedEmail,
            linkedin_github_url: safeLinkedin,
            resume_storage_path: storagePath,
            resume_text: extracted.rawText,
            years_of_experience: evalRes.data.years_of_experience,
            strongest_project: evalRes.data.strongest_project,
            education: evalRes.data.education,
            extracted_skills: evalRes.data.core_skills,
            extracted_profile: {
                strongest_project: evalRes.data.strongest_project,
                education: evalRes.data.education,
                years_of_experience: evalRes.data.years_of_experience,
            },
            resume_embedding: embedRes.vector,
            semantic_similarity: similarityPct,
            rubric_score: evalRes.data.rubric_score,
            match_score: hybridMatchScore,
            matched_strengths: evalRes.data.matched_strengths,
            missing_gaps: evalRes.data.missing_gaps,
            ai_reasoning_summary: evalRes.data.reasoning_summary,
            ai_latency_ms: totalLatency,
            technical_score: 0,
            final_score: Number((0.4 * hybridMatchScore).toFixed(1)),
            stage,
        })
            .select("id")
            .single();
        if (insErr || !appRow) {
            if ((insErr === null || insErr === void 0 ? void 0 : insErr.message.toLowerCase().includes("duplicate")) ||
                (insErr === null || insErr === void 0 ? void 0 : insErr.message.toLowerCase().includes("unique"))) {
                throw new HttpError(409, "An application with this email has already been submitted for this role.");
            }
            throw new HttpError(500, "Could not save candidate application.");
        }
        const appId = String(appRow.id);
        const empId = String(job.employer_id);
        await recordSupabaseTrace(supabase, Object.assign({ employer_id: empId, job_id: jobId, application_id: appId, operation: "resume_eval" }, evalRes.usage));
        await recordSupabaseTrace(supabase, Object.assign({ employer_id: empId, job_id: jobId, application_id: appId, operation: "resume_embedding" }, embedRes.usage));
        if (qualified) {
            await supabase.from("assessments").insert({
                application_id: appId,
                questions,
                time_limit_seconds: ASSESSMENT_TIME_LIMIT_SECONDS,
                status: "pending",
            });
            await recordSupabaseTrace(supabase, Object.assign({ employer_id: empId, job_id: jobId, application_id: appId, operation: "question_gen" }, qUsage));
            (0, email_1.sendAssessmentInviteEmail)({
                candidateEmail: resolvedEmail,
                candidateName: resolvedName,
                companyName: String(job.company_name),
                jobTitle: String(job.title),
                matchScore: hybridMatchScore,
                assessmentUrl: `/assessment/${appId}`,
            }).catch(() => undefined);
        }
        await supabase
            .from("employers")
            .update({ screenings_used: screeningsUsed + 1 })
            .eq("id", empId);
        return {
            application_id: appId,
            job_id: jobId,
            candidate_name: resolvedName,
            stage,
            match_score: hybridMatchScore,
            semantic_similarity: similarityPct,
            rubric_score: evalRes.data.rubric_score,
            matched_strengths: evalRes.data.matched_strengths,
            missing_gaps: evalRes.data.missing_gaps,
            qualified_for_assessment: qualified,
            assessment_url: qualified ? `/assessment/${appId}` : null,
            ai_latency_ms: totalLatency,
        };
    }
    // In-memory mode
    const store = (0, store_1.getMemoryStore)();
    const job = store.jobs.get(jobId);
    if (!job || !job.is_active) {
        throw new HttpError(404, "Job not found or currently paused.");
    }
    const emp = store.employers.get(job.employer_id);
    if (emp &&
        emp.plan_tier === "free_pilot" &&
        emp.screenings_used >= emp.max_screenings) {
        throw new HttpError(402, "This employer's Free Pilot screening quota (15 candidates) has been reached. The employer must upgrade to Veltrix Pro to accept additional screenings.");
    }
    const normalizedFormEmail = candidateEmail.trim().toLowerCase();
    if (normalizedFormEmail) {
        for (const app of store.applications.values()) {
            if (app.job_id === jobId &&
                app.candidate_email.toLowerCase() === normalizedFormEmail) {
                throw new HttpError(409, "An application with this email has already been submitted for this role.");
            }
        }
    }
    const evalRes = await (0, ai_1.evaluateResume)({
        resumeText: extracted.rawText,
        jobTitle: job.title,
        jobDescription: job.description,
        requiredSkills: job.required_skills,
    });
    const resolvedEmail = normalizedFormEmail || evalRes.data.email.trim().toLowerCase();
    if (!resolvedEmail || !resolvedEmail.includes("@")) {
        throw new HttpError(400, "Please enter your email address in the application form.");
    }
    if (!normalizedFormEmail) {
        for (const app of store.applications.values()) {
            if (app.job_id === jobId &&
                app.candidate_email.toLowerCase() === resolvedEmail) {
                throw new HttpError(409, "An application with this email has already been submitted for this role.");
            }
        }
    }
    const resolvedName = candidateName.trim() || evalRes.data.full_name.trim() || "Candidate";
    const embedRes = await (0, ai_1.generateEmbedding)(extracted.rawText, "RETRIEVAL_DOCUMENT");
    const cosSim = (0, vector_1.cosineSimilarity)(job.job_embedding, embedRes.vector);
    const { similarityPct, hybridMatchScore } = (0, vector_1.computeHybridMatchScore)(evalRes.data.rubric_score, cosSim);
    const passThreshold = (_h = job.pass_threshold) !== null && _h !== void 0 ? _h : PASS_GATE_THRESHOLD;
    const assessLimitSeconds = ((_j = job.assessment_minutes) !== null && _j !== void 0 ? _j : 12) * 60;
    const qualified = hybridMatchScore >= passThreshold;
    const stage = qualified ? "Testing" : "Applied";
    let totalLatency = evalRes.usage.latency_ms + embedRes.usage.latency_ms;
    const appId = node_crypto_1.default.randomUUID();
    let questions = [];
    if (qualified) {
        const qRes = await (0, ai_1.generateAssessmentQuestions)({
            jobTitle: job.title,
            requiredSkills: job.required_skills,
            strongestProject: evalRes.data.strongest_project,
            resumeText: extracted.rawText,
        });
        questions = qRes.questions;
        totalLatency += qRes.usage.latency_ms;
        recordMemoryTrace(Object.assign({ operation: "question_gen" }, qRes.usage));
    }
    recordMemoryTrace(Object.assign({ operation: "resume_eval" }, evalRes.usage));
    recordMemoryTrace(Object.assign({ operation: "resume_embedding" }, embedRes.usage));
    store.applications.set(appId, {
        id: appId,
        job_id: jobId,
        candidate_name: resolvedName,
        candidate_email: resolvedEmail,
        linkedin_github_url: safeLinkedin,
        resume_storage_path: null,
        resume_text: extracted.rawText,
        years_of_experience: evalRes.data.years_of_experience,
        strongest_project: evalRes.data.strongest_project,
        education: evalRes.data.education,
        extracted_skills: evalRes.data.core_skills,
        resume_embedding: embedRes.vector,
        semantic_similarity: similarityPct,
        rubric_score: evalRes.data.rubric_score,
        match_score: hybridMatchScore,
        technical_score: 0,
        final_score: Number((0.4 * hybridMatchScore).toFixed(1)),
        matched_strengths: evalRes.data.matched_strengths,
        missing_gaps: evalRes.data.missing_gaps,
        ai_reasoning_summary: evalRes.data.reasoning_summary,
        ai_latency_ms: totalLatency,
        stage,
        created_at: new Date().toISOString(),
    });
    if (qualified) {
        store.assessments.set(appId, {
            application_id: appId,
            questions,
            answers: [],
            question_evaluations: [],
            sandbox_language: "python",
            sandbox_code: null,
            sandbox_output: null,
            assessment_started_at: null,
            submitted_at: null,
            time_limit_seconds: assessLimitSeconds,
            time_taken_seconds: null,
            tab_switches: 0,
            paste_burst_count: 0,
            overtime_flagged: false,
            technical_score: 0,
            grading_feedback: null,
            status: "pending",
        });
        (0, email_1.sendAssessmentInviteEmail)({
            candidateEmail: resolvedEmail,
            candidateName: resolvedName,
            companyName: job.company_name,
            jobTitle: job.title,
            matchScore: hybridMatchScore,
            assessmentUrl: `/assessment/${appId}`,
        }).catch(() => undefined);
    }
    if (emp) {
        emp.screenings_used += 1;
    }
    return {
        application_id: appId,
        job_id: jobId,
        candidate_name: resolvedName,
        stage,
        match_score: hybridMatchScore,
        semantic_similarity: similarityPct,
        rubric_score: evalRes.data.rubric_score,
        matched_strengths: evalRes.data.matched_strengths,
        missing_gaps: evalRes.data.missing_gaps,
        qualified_for_assessment: qualified,
        assessment_url: qualified ? `/assessment/${appId}` : null,
        ai_latency_ms: totalLatency,
    };
}
async function handleResumeSignedUrl(authHeader, applicationId, cookieHeader) {
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    if (supabase) {
        const cfg = (0, supabase_backend_1.getSupabaseServerConfig)();
        if (!cfg)
            throw new HttpError(500, "Storage configuration missing.");
        const { data: app } = await supabase
            .from("applications")
            .select("id, job_id, resume_storage_path")
            .eq("id", applicationId)
            .maybeSingle();
        if (!app)
            throw new HttpError(404, "Application not found.");
        await requireSupabaseJobOwner(supabase, String(app.job_id), employer.id);
        const path = app.resume_storage_path;
        if (!path) {
            throw new HttpError(404, "No resume file attached to this application.");
        }
        const { data: signedData } = await supabase.storage
            .from(cfg.bucket)
            .createSignedUrl(path, 60);
        if (!(signedData === null || signedData === void 0 ? void 0 : signedData.signedUrl)) {
            throw new HttpError(500, "Failed to generate signed resume download URL.");
        }
        return { signed_url: signedData.signedUrl, expires_in_seconds: 60 };
    }
    const store = (0, store_1.getMemoryStore)();
    const app = store.applications.get(applicationId);
    if (!app)
        throw new HttpError(404, "Application not found.");
    const job = store.jobs.get(app.job_id);
    if (!job || job.employer_id !== employer.id) {
        throw new HttpError(403, "You do not have permission to access this file.");
    }
    throw new HttpError(404, "No resume file attached to this application.");
}
async function handleUpdateStage(authHeader, applicationId, stage, cookieHeader) {
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    requireRole(employer, "owner", "recruiter");
    if (!VALID_STAGES.has(stage)) {
        throw new HttpError(400, "Invalid application pipeline stage.");
    }
    if (supabase) {
        const { data: app } = await supabase
            .from("applications")
            .select("id, job_id")
            .eq("id", applicationId)
            .maybeSingle();
        if (!app)
            throw new HttpError(404, "Application not found.");
        await requireSupabaseJobOwner(supabase, String(app.job_id), employer.id);
        await supabase
            .from("applications")
            .update({ stage })
            .eq("id", applicationId);
        return { application_id: applicationId, stage };
    }
    const store = (0, store_1.getMemoryStore)();
    const app = store.applications.get(applicationId);
    if (!app)
        throw new HttpError(404, "Application not found.");
    const job = store.jobs.get(app.job_id);
    if (!job || job.employer_id !== employer.id) {
        throw new HttpError(403, "You do not have permission to update this candidate.");
    }
    const prevStage = app.stage;
    app.stage = stage;
    recordMemoryAudit({
        employer,
        action: "candidate.stage_changed",
        entity_type: "application",
        entity_id: applicationId,
        summary: `Moved ${app.candidate_name} from ${prevStage} to ${stage}`,
    });
    return { application_id: applicationId, stage };
}
async function handleBulkUpdateStage(authHeader, body, cookieHeader) {
    var _a;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    requireRole(employer, "owner", "recruiter");
    const targetStage = String((_a = body.stage) !== null && _a !== void 0 ? _a : "");
    if (!VALID_STAGES.has(targetStage)) {
        throw new HttpError(400, "Invalid target stage.");
    }
    const ids = Array.isArray(body.application_ids)
        ? body.application_ids.map((id) => String(id).trim()).filter(Boolean)
        : [];
    if (ids.length === 0) {
        throw new HttpError(400, "Select at least one candidate application.");
    }
    if (supabase) {
        const employerJobs = await handleListEmployerJobs(authHeader, cookieHeader);
        const ownedJobIds = new Set(employerJobs.map((j) => j.id));
        const { data: apps } = await supabase
            .from("applications")
            .select("id, job_id")
            .in("id", ids);
        const ownedAppIds = (apps !== null && apps !== void 0 ? apps : [])
            .filter((a) => ownedJobIds.has(String(a.job_id)))
            .map((a) => String(a.id));
        if (ownedAppIds.length > 0) {
            await supabase
                .from("applications")
                .update({ stage: targetStage })
                .in("id", ownedAppIds);
        }
        return { updated_count: ownedAppIds.length, stage: targetStage };
    }
    const store = (0, store_1.getMemoryStore)();
    let updatedCount = 0;
    for (const appId of ids) {
        const app = store.applications.get(appId);
        if (!app)
            continue;
        const job = store.jobs.get(app.job_id);
        if (!job || job.employer_id !== employer.id)
            continue;
        app.stage = targetStage;
        updatedCount += 1;
    }
    if (updatedCount > 0) {
        recordMemoryAudit({
            employer,
            action: "candidate.bulk_stage_changed",
            entity_type: "application",
            entity_id: null,
            summary: `Bulk-updated ${updatedCount} candidate(s) to ${targetStage}`,
        });
    }
    return { updated_count: updatedCount, stage: targetStage };
}
async function handleListNotes(authHeader, applicationId, cookieHeader) {
    var _a;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    if (supabase) {
        const { data: app } = await supabase
            .from("applications")
            .select("id, job_id")
            .eq("id", applicationId)
            .maybeSingle();
        if (!app)
            throw new HttpError(404, "Application not found.");
        await requireSupabaseJobOwner(supabase, String(app.job_id), employer.id);
        const { data: rows } = await supabase
            .from("application_notes")
            .select("id, application_id, author_email, note, created_at")
            .eq("application_id", applicationId)
            .order("created_at", { ascending: false });
        return (rows !== null && rows !== void 0 ? rows : []).map((r) => ({
            id: String(r.id),
            application_id: String(r.application_id),
            author_email: String(r.author_email),
            note: String(r.note),
            created_at: String(r.created_at),
        }));
    }
    const store = (0, store_1.getMemoryStore)();
    const app = store.applications.get(applicationId);
    if (!app)
        throw new HttpError(404, "Application not found.");
    const job = store.jobs.get(app.job_id);
    if (!job || job.employer_id !== employer.id) {
        throw new HttpError(403, "You do not have permission to access candidate notes.");
    }
    return (_a = store.notes.get(applicationId)) !== null && _a !== void 0 ? _a : [];
}
async function handleAddNote(authHeader, applicationId, note, cookieHeader) {
    var _a;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    const cleaned = note.trim();
    if (cleaned.length < 2) {
        throw new HttpError(400, "Note must be at least 2 characters.");
    }
    if (cleaned.length > 4000) {
        throw new HttpError(400, "Note exceeds 4000 character limit.");
    }
    if (supabase) {
        const { data: app } = await supabase
            .from("applications")
            .select("id, job_id")
            .eq("id", applicationId)
            .maybeSingle();
        if (!app)
            throw new HttpError(404, "Application not found.");
        await requireSupabaseJobOwner(supabase, String(app.job_id), employer.id);
        const { data: row, error } = await supabase
            .from("application_notes")
            .insert({
            application_id: applicationId,
            employer_id: employer.id,
            author_email: employer.actor_email,
            note: cleaned,
        })
            .select("*")
            .single();
        if (error || !row) {
            throw new HttpError(500, "Could not save team note.");
        }
        return {
            id: String(row.id),
            application_id: String(row.application_id),
            author_email: String(row.author_email),
            note: String(row.note),
            created_at: String(row.created_at),
        };
    }
    const store = (0, store_1.getMemoryStore)();
    const app = store.applications.get(applicationId);
    if (!app)
        throw new HttpError(404, "Application not found.");
    const job = store.jobs.get(app.job_id);
    if (!job || job.employer_id !== employer.id) {
        throw new HttpError(403, "You do not have permission to add notes to this candidate.");
    }
    const entry = {
        id: node_crypto_1.default.randomUUID(),
        application_id: applicationId,
        author_email: employer.actor_email,
        note: cleaned,
        created_at: new Date().toISOString(),
    };
    const existing = (_a = store.notes.get(applicationId)) !== null && _a !== void 0 ? _a : [];
    store.notes.set(applicationId, [entry, ...existing]);
    recordMemoryAudit({
        employer,
        action: "candidate.note_added",
        entity_type: "application",
        entity_id: applicationId,
        summary: `Added evaluation note for ${app.candidate_name}`,
    });
    return entry;
}
async function handleGetAssessment(applicationId) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k;
    const supabase = (0, supabase_backend_1.getSupabaseAdminClient)();
    if (supabase) {
        const { data: app } = await supabase
            .from("applications")
            .select("id, job_id, candidate_name, match_score, final_score, stage")
            .eq("id", applicationId)
            .maybeSingle();
        if (!app)
            throw new HttpError(404, "Assessment not found.");
        const { data: job } = await supabase
            .from("jobs")
            .select("id, employer_id, title, company_name, calendly_url")
            .eq("id", app.job_id)
            .maybeSingle();
        const { data: assess } = await supabase
            .from("assessments")
            .select("*")
            .eq("application_id", applicationId)
            .maybeSingle();
        if (!job || !assess) {
            throw new HttpError(404, "Assessment is unavailable for this application.");
        }
        const limit = Number((_a = assess.time_limit_seconds) !== null && _a !== void 0 ? _a : ASSESSMENT_TIME_LIMIT_SECONDS);
        const startedAt = (_b = assess.assessment_started_at) !== null && _b !== void 0 ? _b : null;
        const statusVal = String(assess.status);
        const remaining = statusVal === "submitted" || statusVal === "graded"
            ? 0
            : computeRemainingSeconds(startedAt, limit);
        return {
            application_id: applicationId,
            candidate_name: String(app.candidate_name),
            job_title: String(job.title),
            company_name: String(job.company_name),
            status: statusVal,
            time_limit_seconds: limit,
            remaining_seconds: remaining,
            assessment_started_at: startedAt,
            tab_switches: Number((_c = assess.tab_switches) !== null && _c !== void 0 ? _c : 0),
            paste_burst_count: Number((_d = assess.paste_burst_count) !== null && _d !== void 0 ? _d : 0),
            questions: statusVal === "in_progress"
                ? sanitizeQuestions((_e = assess.questions) !== null && _e !== void 0 ? _e : [])
                : [],
            sandbox_language: (_f = assess.sandbox_language) !== null && _f !== void 0 ? _f : "python",
            sandbox_code: (_g = assess.sandbox_code) !== null && _g !== void 0 ? _g : null,
            sandbox_output: (_h = assess.sandbox_output) !== null && _h !== void 0 ? _h : null,
            technical_score: statusVal === "graded" ? Number((_j = assess.technical_score) !== null && _j !== void 0 ? _j : 0) : null,
            final_score: statusVal === "graded" ? Number((_k = app.final_score) !== null && _k !== void 0 ? _k : 0) : null,
        };
    }
    const store = (0, store_1.getMemoryStore)();
    const app = store.applications.get(applicationId);
    const assess = store.assessments.get(applicationId);
    const job = app ? store.jobs.get(app.job_id) : undefined;
    if (!app || !assess || !job) {
        throw new HttpError(404, "Assessment not found.");
    }
    const remaining = assess.status === "submitted" || assess.status === "graded"
        ? 0
        : computeRemainingSeconds(assess.assessment_started_at, assess.time_limit_seconds);
    return {
        application_id: applicationId,
        candidate_name: app.candidate_name,
        job_title: job.title,
        company_name: job.company_name,
        status: assess.status,
        time_limit_seconds: assess.time_limit_seconds,
        remaining_seconds: remaining,
        assessment_started_at: assess.assessment_started_at,
        tab_switches: assess.tab_switches,
        paste_burst_count: assess.paste_burst_count,
        questions: assess.status === "in_progress"
            ? sanitizeQuestions(assess.questions)
            : [],
        sandbox_language: assess.sandbox_language,
        sandbox_code: assess.sandbox_code,
        sandbox_output: assess.sandbox_output,
        technical_score: assess.status === "graded" ? assess.technical_score : null,
        final_score: assess.status === "graded" ? app.final_score : null,
    };
}
async function handleStartAssessment(applicationId) {
    var _a, _b, _c;
    const supabase = (0, supabase_backend_1.getSupabaseAdminClient)();
    if (supabase) {
        const { data: assess } = await supabase
            .from("assessments")
            .select("*")
            .eq("application_id", applicationId)
            .maybeSingle();
        if (!assess) {
            throw new HttpError(404, "Assessment is unavailable for this application.");
        }
        if (assess.status === "submitted" || assess.status === "graded") {
            throw new HttpError(400, "This verification assessment has already been submitted.");
        }
        const limit = Number((_a = assess.time_limit_seconds) !== null && _a !== void 0 ? _a : ASSESSMENT_TIME_LIMIT_SECONDS);
        let startedAt = (_b = assess.assessment_started_at) !== null && _b !== void 0 ? _b : null;
        if (!startedAt) {
            startedAt = new Date().toISOString();
            await supabase
                .from("assessments")
                .update({ assessment_started_at: startedAt, status: "in_progress" })
                .eq("application_id", applicationId);
        }
        return {
            application_id: applicationId,
            status: "in_progress",
            assessment_started_at: startedAt,
            time_limit_seconds: limit,
            remaining_seconds: computeRemainingSeconds(startedAt, limit),
            questions: sanitizeQuestions((_c = assess.questions) !== null && _c !== void 0 ? _c : []),
        };
    }
    const store = (0, store_1.getMemoryStore)();
    const assess = store.assessments.get(applicationId);
    if (!assess) {
        throw new HttpError(404, "Assessment is unavailable for this application.");
    }
    if (assess.status === "submitted" || assess.status === "graded") {
        throw new HttpError(400, "This verification assessment has already been submitted.");
    }
    if (!assess.assessment_started_at) {
        assess.assessment_started_at = new Date().toISOString();
        assess.status = "in_progress";
    }
    return {
        application_id: applicationId,
        status: "in_progress",
        assessment_started_at: assess.assessment_started_at,
        time_limit_seconds: assess.time_limit_seconds,
        remaining_seconds: computeRemainingSeconds(assess.assessment_started_at, assess.time_limit_seconds),
        questions: sanitizeQuestions(assess.questions),
    };
}
async function handleTelemetry(applicationId, body) {
    var _a, _b, _c, _d, _e, _f;
    const incomingTabs = Math.min(500, Math.max(0, Math.floor(Number((_a = body.tab_switches) !== null && _a !== void 0 ? _a : 0) || 0)));
    const incomingPastes = Math.min(500, Math.max(0, Math.floor(Number((_b = body.paste_burst_count) !== null && _b !== void 0 ? _b : 0) || 0)));
    const supabase = (0, supabase_backend_1.getSupabaseAdminClient)();
    if (supabase) {
        const { data: assess } = await supabase
            .from("assessments")
            .select("status, tab_switches, paste_burst_count")
            .eq("application_id", applicationId)
            .maybeSingle();
        if (!assess)
            throw new HttpError(404, "Assessment not found.");
        if (assess.status !== "in_progress") {
            return {
                tab_switches: Number((_c = assess.tab_switches) !== null && _c !== void 0 ? _c : 0),
                paste_burst_count: Number((_d = assess.paste_burst_count) !== null && _d !== void 0 ? _d : 0),
            };
        }
        const nextTabs = Math.max(Number((_e = assess.tab_switches) !== null && _e !== void 0 ? _e : 0), incomingTabs);
        const nextPastes = Math.max(Number((_f = assess.paste_burst_count) !== null && _f !== void 0 ? _f : 0), incomingPastes);
        await supabase
            .from("assessments")
            .update({ tab_switches: nextTabs, paste_burst_count: nextPastes })
            .eq("application_id", applicationId);
        return { tab_switches: nextTabs, paste_burst_count: nextPastes };
    }
    const store = (0, store_1.getMemoryStore)();
    const assess = store.assessments.get(applicationId);
    if (!assess)
        throw new HttpError(404, "Assessment not found.");
    if (assess.status === "in_progress") {
        assess.tab_switches = Math.max(assess.tab_switches, incomingTabs);
        assess.paste_burst_count = Math.max(assess.paste_burst_count, incomingPastes);
    }
    return {
        tab_switches: assess.tab_switches,
        paste_burst_count: assess.paste_burst_count,
    };
}
async function handleRunCode(applicationId, body) {
    var _a, _b, _c, _d;
    const supabase = (0, supabase_backend_1.getSupabaseAdminClient)();
    if (supabase) {
        const { data: assess } = await supabase
            .from("assessments")
            .select("status")
            .eq("application_id", applicationId)
            .maybeSingle();
        if (!assess)
            throw new HttpError(404, "Assessment not found.");
        if (assess.status !== "in_progress") {
            throw new HttpError(400, "Assessment must be active to run sandbox code.");
        }
    }
    else {
        const assess = (0, store_1.getMemoryStore)().assessments.get(applicationId);
        if (!assess)
            throw new HttpError(404, "Assessment not found.");
        if (assess.status !== "in_progress") {
            throw new HttpError(400, "Assessment must be active to run sandbox code.");
        }
    }
    let result;
    try {
        result = await (0, sandbox_1.executeCandidateCode)((_a = body.language) !== null && _a !== void 0 ? _a : "python", (_b = body.code) !== null && _b !== void 0 ? _b : "");
    }
    catch (err) {
        if (err instanceof sandbox_1.SandboxValidationError) {
            throw new HttpError(err.status, err.message);
        }
        throw err;
    }
    if (supabase) {
        await supabase
            .from("assessments")
            .update({
            sandbox_language: result.language,
            sandbox_code: ((_c = body.code) !== null && _c !== void 0 ? _c : "").trim(),
            sandbox_output: result.stderr || result.stdout,
        })
            .eq("application_id", applicationId);
    }
    else {
        const assess = (0, store_1.getMemoryStore)().assessments.get(applicationId);
        if (assess) {
            assess.sandbox_language = result.language;
            assess.sandbox_code = ((_d = body.code) !== null && _d !== void 0 ? _d : "").trim();
            assess.sandbox_output = result.stderr || result.stdout;
        }
    }
    return result;
}
async function handleSubmitAssessment(applicationId, body) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j;
    const answers = (Array.isArray(body.answers) ? body.answers : [])
        .slice(0, 10)
        .map((a) => {
        var _a;
        return ({
            question_id: Number(a.question_id),
            answer: String((_a = a.answer) !== null && _a !== void 0 ? _a : "").slice(0, 8000),
        });
    });
    const supabase = (0, supabase_backend_1.getSupabaseAdminClient)();
    if (supabase) {
        const { data: app } = await supabase
            .from("applications")
            .select("id, job_id, candidate_name, match_score")
            .eq("id", applicationId)
            .maybeSingle();
        const { data: assess } = await supabase
            .from("assessments")
            .select("*")
            .eq("application_id", applicationId)
            .maybeSingle();
        const job = app
            ? (await supabase
                .from("jobs")
                .select("id, employer_id, company_name, title, calendly_url")
                .eq("id", app.job_id)
                .maybeSingle()).data
            : null;
        if (!app || !assess || !job) {
            throw new HttpError(404, "Assessment not found.");
        }
        if (assess.status === "submitted" || assess.status === "graded") {
            throw new HttpError(400, "Assessment has already been submitted.");
        }
        if (!assess.assessment_started_at) {
            throw new HttpError(400, "Assessment must be started before submitting answers.");
        }
        const nowDt = new Date();
        const startedMs = new Date(String(assess.assessment_started_at)).getTime();
        const limitSeconds = Number((_a = assess.time_limit_seconds) !== null && _a !== void 0 ? _a : ASSESSMENT_TIME_LIMIT_SECONDS);
        const timeTaken = Math.max(0, Math.floor((nowDt.getTime() - startedMs) / 1000));
        if (timeTaken > limitSeconds + 180) {
            throw new HttpError(400, "Submission window expired beyond the allowed server grace period.");
        }
        const overtimeFlagged = timeTaken > limitSeconds + ASSESSMENT_GRACE_SECONDS;
        const tabSwitches = Math.max(Number((_b = assess.tab_switches) !== null && _b !== void 0 ? _b : 0), Math.max(0, Number((_c = body.tab_switches) !== null && _c !== void 0 ? _c : 0) || 0));
        const pasteBursts = Math.max(Number((_d = assess.paste_burst_count) !== null && _d !== void 0 ? _d : 0), Math.max(0, Number((_e = body.paste_burst_count) !== null && _e !== void 0 ? _e : 0) || 0));
        const { data: gradeData, usage } = await (0, ai_1.gradeAssessment)({
            jobTitle: String(job.title),
            questions: (_f = assess.questions) !== null && _f !== void 0 ? _f : [],
            answers,
        });
        let feedback = gradeData.grading_feedback.trim();
        if (overtimeFlagged) {
            feedback = `[Overtime submission flagged: ${timeTaken}s] ${feedback}`;
        }
        const techScore = gradeData.technical_score;
        const finalScore = (0, vector_1.computeFinalScore)(Number((_g = app.match_score) !== null && _g !== void 0 ? _g : 0), techScore);
        const updates = {
            answers,
            question_evaluations: gradeData.question_evaluations,
            submitted_at: nowDt.toISOString(),
            time_taken_seconds: timeTaken,
            tab_switches: tabSwitches,
            paste_burst_count: pasteBursts,
            overtime_flagged: overtimeFlagged,
            technical_score: techScore,
            grading_feedback: feedback,
            ai_latency_ms: usage.latency_ms,
            status: "graded",
        };
        if (body.sandbox_code) {
            updates.sandbox_language = body.sandbox_language || "python";
            updates.sandbox_code = String(body.sandbox_code).slice(0, 8000);
            if (body.sandbox_output) {
                updates.sandbox_output = String(body.sandbox_output).slice(0, 4000);
            }
        }
        await supabase
            .from("assessments")
            .update(updates)
            .eq("application_id", applicationId);
        await supabase
            .from("applications")
            .update({
            technical_score: techScore,
            final_score: finalScore,
            stage: "Completed",
        })
            .eq("id", applicationId);
        await recordSupabaseTrace(supabase, Object.assign({ employer_id: String(job.employer_id), job_id: String(job.id), application_id: applicationId, operation: "assessment_grade" }, usage));
        let autoBookingUrl = null;
        if (finalScore >= 80) {
            const { data: empRow } = await supabase
                .from("employers")
                .select("email, calendly_url")
                .eq("id", job.employer_id)
                .maybeSingle();
            const rawCal = job.calendly_url || (empRow === null || empRow === void 0 ? void 0 : empRow.calendly_url);
            autoBookingUrl = (0, url_1.sanitizeExternalUrl)(rawCal ? String(rawCal) : null);
            if (empRow === null || empRow === void 0 ? void 0 : empRow.email) {
                (0, email_1.sendShortlistAlertEmail)({
                    employerEmail: String(empRow.email),
                    companyName: String(job.company_name),
                    jobTitle: String(job.title),
                    candidateName: String(app.candidate_name),
                    finalScore,
                    technicalScore: techScore,
                }).catch(() => undefined);
            }
        }
        return {
            application_id: applicationId,
            status: "graded",
            technical_score: techScore,
            final_score: finalScore,
            overtime_flagged: overtimeFlagged,
            time_taken_seconds: timeTaken,
            tab_switches: tabSwitches,
            paste_burst_count: pasteBursts,
            ai_latency_ms: usage.latency_ms,
            auto_booking_url: autoBookingUrl,
        };
    }
    // In-memory mode
    const store = (0, store_1.getMemoryStore)();
    const app = store.applications.get(applicationId);
    const assess = store.assessments.get(applicationId);
    const job = app ? store.jobs.get(app.job_id) : undefined;
    if (!app || !assess || !job) {
        throw new HttpError(404, "Assessment not found.");
    }
    if (assess.status === "submitted" || assess.status === "graded") {
        throw new HttpError(400, "Assessment has already been submitted.");
    }
    if (!assess.assessment_started_at) {
        throw new HttpError(400, "Assessment must be started before submitting answers.");
    }
    const nowDt = new Date();
    const startedMs = new Date(assess.assessment_started_at).getTime();
    const timeTaken = Math.max(0, Math.floor((nowDt.getTime() - startedMs) / 1000));
    if (timeTaken > assess.time_limit_seconds + 180) {
        throw new HttpError(400, "Submission window expired beyond the allowed server grace period.");
    }
    const overtimeFlagged = timeTaken > assess.time_limit_seconds + ASSESSMENT_GRACE_SECONDS;
    const tabSwitches = Math.max(assess.tab_switches, Math.max(0, Number((_h = body.tab_switches) !== null && _h !== void 0 ? _h : 0) || 0));
    const pasteBursts = Math.max(assess.paste_burst_count, Math.max(0, Number((_j = body.paste_burst_count) !== null && _j !== void 0 ? _j : 0) || 0));
    const { data: gradeData, usage } = await (0, ai_1.gradeAssessment)({
        jobTitle: job.title,
        questions: assess.questions,
        answers,
    });
    recordMemoryTrace(Object.assign({ operation: "assessment_grade" }, usage));
    let feedback = gradeData.grading_feedback.trim();
    if (overtimeFlagged) {
        feedback = `[Overtime submission flagged: ${timeTaken}s] ${feedback}`;
    }
    const techScore = gradeData.technical_score;
    const finalScore = (0, vector_1.computeFinalScore)(app.match_score, techScore);
    assess.answers = answers;
    assess.question_evaluations = gradeData.question_evaluations;
    assess.submitted_at = nowDt.toISOString();
    assess.time_taken_seconds = timeTaken;
    assess.tab_switches = tabSwitches;
    assess.paste_burst_count = pasteBursts;
    assess.overtime_flagged = overtimeFlagged;
    assess.technical_score = techScore;
    assess.grading_feedback = feedback;
    assess.status = "graded";
    if (body.sandbox_code) {
        assess.sandbox_language = body.sandbox_language || "python";
        assess.sandbox_code = String(body.sandbox_code).slice(0, 8000);
        if (body.sandbox_output) {
            assess.sandbox_output = String(body.sandbox_output).slice(0, 4000);
        }
    }
    app.technical_score = techScore;
    app.final_score = finalScore;
    app.stage = "Completed";
    const emp = store.employers.get(job.employer_id);
    const autoBookingUrl = finalScore >= 80
        ? (0, url_1.sanitizeExternalUrl)(job.calendly_url || (emp === null || emp === void 0 ? void 0 : emp.calendly_url) || null)
        : null;
    if (finalScore >= 80 && (emp === null || emp === void 0 ? void 0 : emp.email)) {
        (0, email_1.sendShortlistAlertEmail)({
            employerEmail: emp.email,
            companyName: job.company_name,
            jobTitle: job.title,
            candidateName: app.candidate_name,
            finalScore,
            technicalScore: techScore,
        }).catch(() => undefined);
    }
    return {
        application_id: applicationId,
        status: "graded",
        technical_score: techScore,
        final_score: finalScore,
        overtime_flagged: overtimeFlagged,
        time_taken_seconds: timeTaken,
        tab_switches: tabSwitches,
        paste_burst_count: pasteBursts,
        ai_latency_ms: usage.latency_ms,
        auto_booking_url: autoBookingUrl,
    };
}
async function handleAnalyticsOverview(authHeader, cookieHeader) {
    var _a, _b, _c, _d, _e, _f;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    const langfuseEnabled = Boolean(((_a = process.env.LANGFUSE_PUBLIC_KEY) === null || _a === void 0 ? void 0 : _a.trim()) &&
        ((_b = process.env.LANGFUSE_SECRET_KEY) === null || _b === void 0 ? void 0 : _b.trim()));
    const e2bEnabled = Boolean((_c = process.env.E2B_API_KEY) === null || _c === void 0 ? void 0 : _c.trim());
    if (supabase) {
        const { data: jobRows } = await supabase
            .from("jobs")
            .select("id, title, is_active")
            .eq("employer_id", employer.id);
        const jobs = jobRows !== null && jobRows !== void 0 ? jobRows : [];
        const jobIds = jobs.map((j) => String(j.id));
        let appRows = [];
        if (jobIds.length > 0) {
            const { data } = await supabase
                .from("applications")
                .select("id, job_id, match_score, technical_score, final_score, stage")
                .in("job_id", jobIds);
            appRows = (data !== null && data !== void 0 ? data : []);
        }
        const appIds = appRows.map((a) => String(a.id));
        let cleanSessions = 0;
        let flaggedSessions = 0;
        if (appIds.length > 0) {
            const { data: assessRows } = await supabase
                .from("assessments")
                .select("tab_switches, paste_burst_count, overtime_flagged, status")
                .in("application_id", appIds);
            for (const a of assessRows !== null && assessRows !== void 0 ? assessRows : []) {
                if (String(a.status) !== "graded")
                    continue;
                const flagged = Number((_d = a.tab_switches) !== null && _d !== void 0 ? _d : 0) > 0 ||
                    Number((_e = a.paste_burst_count) !== null && _e !== void 0 ? _e : 0) > 0 ||
                    Boolean(a.overtime_flagged);
                if (flagged)
                    flaggedSessions += 1;
                else
                    cleanSessions += 1;
            }
        }
        let traceRows = [];
        try {
            const { data } = await supabase
                .from("ai_traces")
                .select("id, operation, model, prompt_tokens, completion_tokens, total_tokens, estimated_cost_usd, latency_ms, status, created_at")
                .eq("employer_id", employer.id)
                .order("created_at", { ascending: false })
                .limit(25);
            traceRows = (data !== null && data !== void 0 ? data : []);
        }
        catch (_g) {
            traceRows = [];
        }
        const totalApps = appRows.length;
        const passedGate = appRows.filter((a) => { var _a; return Number((_a = a.match_score) !== null && _a !== void 0 ? _a : 0) >= 70; }).length;
        const completed = appRows.filter((a) => ["Completed", "Shortlisted"].includes(String(a.stage))).length;
        const shortlisted = appRows.filter((a) => String(a.stage) === "Shortlisted").length;
        const avgMatch = totalApps
            ? Number((appRows.reduce((s, a) => { var _a; return s + Number((_a = a.match_score) !== null && _a !== void 0 ? _a : 0); }, 0) /
                totalApps).toFixed(1))
            : 0;
        const techList = appRows
            .map((a) => { var _a; return Number((_a = a.technical_score) !== null && _a !== void 0 ? _a : 0); })
            .filter((n) => n > 0);
        const avgTech = techList.length
            ? Number((techList.reduce((s, n) => s + n, 0) / techList.length).toFixed(1))
            : 0;
        const avgFinal = totalApps
            ? Number((appRows.reduce((s, a) => { var _a; return s + Number((_a = a.final_score) !== null && _a !== void 0 ? _a : 0); }, 0) /
                totalApps).toFixed(1))
            : 0;
        const buckets = [
            { label: "0-39", count: 0 },
            { label: "40-59", count: 0 },
            { label: "60-79", count: 0 },
            { label: "80-100", count: 0 },
        ];
        for (const a of appRows) {
            const sc = Number((_f = a.final_score) !== null && _f !== void 0 ? _f : 0);
            if (sc < 40)
                buckets[0].count += 1;
            else if (sc < 60)
                buckets[1].count += 1;
            else if (sc < 80)
                buckets[2].count += 1;
            else
                buckets[3].count += 1;
        }
        const jobBreakdown = jobs.map((j) => {
            var _a;
            const jid = String(j.id);
            const jApps = appRows.filter((a) => String(a.job_id) === jid);
            return {
                job_id: jid,
                title: String((_a = j.title) !== null && _a !== void 0 ? _a : "Role"),
                applicant_count: jApps.length,
                qualified_count: jApps.filter((a) => { var _a; return Number((_a = a.match_score) !== null && _a !== void 0 ? _a : 0) >= 70; })
                    .length,
                shortlisted_count: jApps.filter((a) => String(a.stage) === "Shortlisted").length,
                avg_final_score: jApps.length
                    ? Number((jApps.reduce((s, a) => { var _a; return s + Number((_a = a.final_score) !== null && _a !== void 0 ? _a : 0); }, 0) /
                        jApps.length).toFixed(1))
                    : 0,
            };
        });
        const totalTokens = traceRows.reduce((s, t) => { var _a; return s + Number((_a = t.total_tokens) !== null && _a !== void 0 ? _a : 0); }, 0);
        const totalCost = Number(traceRows
            .reduce((s, t) => { var _a; return s + Number((_a = t.estimated_cost_usd) !== null && _a !== void 0 ? _a : 0); }, 0)
            .toFixed(6));
        const avgLatency = traceRows.length
            ? Math.floor(traceRows.reduce((s, t) => { var _a; return s + Number((_a = t.latency_ms) !== null && _a !== void 0 ? _a : 0); }, 0) /
                traceRows.length)
            : 0;
        const traces = traceRows.map((t) => {
            var _a, _b, _c, _d, _e, _f;
            return ({
                id: String(t.id),
                operation: String(t.operation),
                model: String(t.model),
                prompt_tokens: Number((_a = t.prompt_tokens) !== null && _a !== void 0 ? _a : 0),
                completion_tokens: Number((_b = t.completion_tokens) !== null && _b !== void 0 ? _b : 0),
                total_tokens: Number((_c = t.total_tokens) !== null && _c !== void 0 ? _c : 0),
                estimated_cost_usd: Number((_d = t.estimated_cost_usd) !== null && _d !== void 0 ? _d : 0),
                latency_ms: Number((_e = t.latency_ms) !== null && _e !== void 0 ? _e : 0),
                status: String((_f = t.status) !== null && _f !== void 0 ? _f : "ok"),
                created_at: String(t.created_at),
            });
        });
        return {
            total_jobs: jobs.length,
            active_jobs: jobs.filter((j) => Boolean(j.is_active)).length,
            total_applicants: totalApps,
            passed_cv_gate: passedGate,
            completed_assessments: completed,
            shortlisted_count: shortlisted,
            avg_match_score: avgMatch,
            avg_technical_score: avgTech,
            avg_final_score: avgFinal,
            avg_ai_latency_ms: avgLatency,
            total_ai_tokens: totalTokens,
            total_estimated_cost_usd: totalCost,
            clean_sessions_count: cleanSessions,
            flagged_sessions_count: flaggedSessions,
            score_distribution: buckets,
            job_breakdown: jobBreakdown,
            recent_traces: traces,
            langfuse_enabled: langfuseEnabled,
            e2b_enabled: e2bEnabled,
            observability_note: langfuseEnabled
                ? "Langfuse cloud sync active"
                : "Local PostgreSQL ai_traces logging active (set LANGFUSE_PUBLIC_KEY & LANGFUSE_SECRET_KEY to stream to Langfuse)",
        };
    }
    // In-memory mode
    const store = (0, store_1.getMemoryStore)();
    const jobs = Array.from(store.jobs.values()).filter((j) => j.employer_id === employer.id);
    const jobIds = new Set(jobs.map((j) => j.id));
    const apps = Array.from(store.applications.values()).filter((a) => jobIds.has(a.job_id));
    let cleanSessions = 0;
    let flaggedSessions = 0;
    for (const a of apps) {
        const assess = store.assessments.get(a.id);
        if (!assess || assess.status !== "graded")
            continue;
        if (isFlaggedCandidate(assess))
            flaggedSessions += 1;
        else
            cleanSessions += 1;
    }
    const totalApps = apps.length;
    const passedGate = apps.filter((a) => {
        var _a, _b;
        const thresh = (_b = (_a = store.jobs.get(a.job_id)) === null || _a === void 0 ? void 0 : _a.pass_threshold) !== null && _b !== void 0 ? _b : 70;
        return a.match_score >= thresh;
    }).length;
    const completed = apps.filter((a) => ["Completed", "Shortlisted"].includes(a.stage)).length;
    const shortlisted = apps.filter((a) => a.stage === "Shortlisted").length;
    const avgMatch = totalApps
        ? Number((apps.reduce((s, a) => s + a.match_score, 0) / totalApps).toFixed(1))
        : 0;
    const techList = apps
        .map((a) => a.technical_score)
        .filter((n) => n > 0);
    const avgTech = techList.length
        ? Number((techList.reduce((s, n) => s + n, 0) / techList.length).toFixed(1))
        : 0;
    const avgFinal = totalApps
        ? Number((apps.reduce((s, a) => s + a.final_score, 0) / totalApps).toFixed(1))
        : 0;
    const buckets = [
        { label: "0-39", count: 0 },
        { label: "40-59", count: 0 },
        { label: "60-79", count: 0 },
        { label: "80-100", count: 0 },
    ];
    for (const a of apps) {
        if (a.final_score < 40)
            buckets[0].count += 1;
        else if (a.final_score < 60)
            buckets[1].count += 1;
        else if (a.final_score < 80)
            buckets[2].count += 1;
        else
            buckets[3].count += 1;
    }
    const jobBreakdown = jobs.map((j) => {
        var _a;
        const jApps = apps.filter((a) => a.job_id === j.id);
        const thresh = (_a = j.pass_threshold) !== null && _a !== void 0 ? _a : 70;
        return {
            job_id: j.id,
            title: j.title,
            applicant_count: jApps.length,
            qualified_count: jApps.filter((a) => a.match_score >= thresh).length,
            shortlisted_count: jApps.filter((a) => a.stage === "Shortlisted").length,
            avg_final_score: jApps.length
                ? Number((jApps.reduce((s, a) => s + a.final_score, 0) / jApps.length).toFixed(1))
                : 0,
        };
    });
    const traces = store.traces.slice(0, 25);
    const totalTokens = traces.reduce((s, t) => s + t.total_tokens, 0);
    const totalCost = Number(traces.reduce((s, t) => s + t.estimated_cost_usd, 0).toFixed(6));
    const avgLatency = traces.length
        ? Math.floor(traces.reduce((s, t) => s + t.latency_ms, 0) / traces.length)
        : apps.length
            ? Math.floor(apps.reduce((s, a) => s + a.ai_latency_ms, 0) / apps.length)
            : 0;
    return {
        total_jobs: jobs.length,
        active_jobs: jobs.filter((j) => j.is_active).length,
        total_applicants: totalApps,
        passed_cv_gate: passedGate,
        completed_assessments: completed,
        shortlisted_count: shortlisted,
        avg_match_score: avgMatch,
        avg_technical_score: avgTech,
        avg_final_score: avgFinal,
        avg_ai_latency_ms: avgLatency,
        total_ai_tokens: totalTokens,
        total_estimated_cost_usd: totalCost,
        clean_sessions_count: cleanSessions,
        flagged_sessions_count: flaggedSessions,
        score_distribution: buckets,
        job_breakdown: jobBreakdown,
        recent_traces: traces,
        langfuse_enabled: langfuseEnabled,
        e2b_enabled: e2bEnabled,
        observability_note: langfuseEnabled
            ? "Langfuse cloud sync active"
            : "In-memory AI trace instrumentation active (configure Langfuse + Supabase to persist long-term telemetry)",
    };
}
async function handleBillingStatus(authHeader, cookieHeader) {
    var _a, _b;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    if (supabase) {
        const { data: activeRows } = await supabase
            .from("jobs")
            .select("id")
            .eq("employer_id", employer.id)
            .eq("is_active", true);
        const isPro = employer.plan_tier === "pro_monthly";
        return {
            company_name: employer.company_name,
            plan_tier: employer.plan_tier,
            active_jobs_count: (activeRows !== null && activeRows !== void 0 ? activeRows : []).length,
            max_active_jobs: isPro ? null : 1,
            screenings_used: employer.screenings_used,
            max_screenings: isPro ? null : employer.max_screenings,
            stripe_payment_link: ((_a = process.env.STRIPE_PAYMENT_LINK) === null || _a === void 0 ? void 0 : _a.trim()) || null,
            global_price_usd: 49,
            local_price_bdt: 4999,
        };
    }
    const store = (0, store_1.getMemoryStore)();
    const emp = getOrCreateMemoryEmployer(employer);
    const activeCount = Array.from(store.jobs.values()).filter((j) => j.employer_id === employer.id && j.is_active).length;
    const isPro = emp.plan_tier === "pro_monthly";
    return {
        company_name: emp.company_name,
        plan_tier: emp.plan_tier,
        active_jobs_count: activeCount,
        max_active_jobs: isPro ? null : 1,
        screenings_used: emp.screenings_used,
        max_screenings: isPro ? null : emp.max_screenings,
        stripe_payment_link: ((_b = process.env.STRIPE_PAYMENT_LINK) === null || _b === void 0 ? void 0 : _b.trim()) || null,
        global_price_usd: 49,
        local_price_bdt: 4999,
    };
}
async function handleBillingUpgradeRequest(authHeader, body, cookieHeader) {
    var _a, _b, _c;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    requireRole(employer, "owner");
    const phone = ((_a = body.contact_phone) !== null && _a !== void 0 ? _a : "").trim();
    if (phone.length < 6) {
        throw new HttpError(400, "Provide a valid contact phone number.");
    }
    if (supabase) {
        const { data: row, error } = await supabase
            .from("billing_requests")
            .insert({
            employer_id: employer.id,
            payment_method: body.payment_method || "bkash",
            contact_phone: phone,
            transaction_reference: ((_b = body.transaction_reference) === null || _b === void 0 ? void 0 : _b.trim()) || null,
            notes: ((_c = body.notes) === null || _c === void 0 ? void 0 : _c.trim()) || null,
            status: "pending",
        })
            .select("*")
            .single();
        if (error || !row) {
            throw new HttpError(500, "Could not submit upgrade request.");
        }
        return {
            id: String(row.id),
            payment_method: String(row.payment_method),
            status: String(row.status),
            message: "Upgrade request received. Our onboarding team will verify and unlock Veltrix Pro unlimited quotas shortly.",
            created_at: String(row.created_at),
        };
    }
    const store = (0, store_1.getMemoryStore)();
    const reqItem = {
        id: node_crypto_1.default.randomUUID(),
        payment_method: body.payment_method || "bkash",
        status: "pending",
        message: "Upgrade request received. Our onboarding team will verify and unlock Veltrix Pro unlimited quotas shortly.",
        created_at: new Date().toISOString(),
    };
    store.billingRequests.push(reqItem);
    recordMemoryAudit({
        employer,
        action: "billing.upgrade_requested",
        entity_type: "billing",
        entity_id: reqItem.id,
        summary: `Submitted Veltrix Pro upgrade request via ${reqItem.payment_method}`,
    });
    return reqItem;
}
async function handleGetTeamSettings(authHeader, cookieHeader) {
    const { employer } = await authenticateEmployer(authHeader, cookieHeader);
    return {
        id: employer.id,
        company_name: employer.company_name,
        email: employer.email,
        role: employer.role,
        plan_tier: employer.plan_tier,
        calendly_url: (0, url_1.sanitizeExternalUrl)(employer.calendly_url),
    };
}
async function handleUpdateTeamSettings(authHeader, body, cookieHeader) {
    var _a;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    requireRole(employer, "owner");
    const safeCalendly = body.calendly_url !== undefined
        ? validateOptionalExternalUrl(body.calendly_url, "Calendar URL")
        : undefined;
    if (supabase) {
        const updates = {};
        if (body.company_name !== undefined) {
            const cname = body.company_name.trim();
            if (cname.length < 2) {
                throw new HttpError(400, "Company name must be at least 2 characters.");
            }
            updates.company_name = cname;
        }
        if (safeCalendly !== undefined) {
            updates.calendly_url = safeCalendly;
        }
        let nextCompany = employer.company_name;
        let nextCalendly = employer.calendly_url;
        if (Object.keys(updates).length > 0) {
            const { data } = await supabase
                .from("employers")
                .update(updates)
                .eq("id", employer.id)
                .select("company_name, calendly_url")
                .single();
            if (data) {
                nextCompany = String(data.company_name || nextCompany);
                nextCalendly = (_a = data.calendly_url) !== null && _a !== void 0 ? _a : null;
            }
        }
        return {
            id: employer.id,
            company_name: nextCompany,
            email: employer.email,
            role: employer.role,
            plan_tier: employer.plan_tier,
            calendly_url: (0, url_1.sanitizeExternalUrl)(nextCalendly),
        };
    }
    const emp = getOrCreateMemoryEmployer(employer);
    if (body.company_name !== undefined) {
        const cname = body.company_name.trim();
        if (cname.length < 2) {
            throw new HttpError(400, "Company name must be at least 2 characters.");
        }
        emp.company_name = cname;
        for (const job of (0, store_1.getMemoryStore)().jobs.values()) {
            if (job.employer_id === emp.id) {
                job.company_name = cname;
            }
        }
    }
    if (safeCalendly !== undefined) {
        emp.calendly_url = safeCalendly;
    }
    recordMemoryAudit({
        employer,
        action: "workspace.settings_updated",
        entity_type: "workspace",
        entity_id: emp.id,
        summary: `Updated workspace settings for ${emp.company_name}`,
    });
    return {
        id: emp.id,
        company_name: emp.company_name,
        email: emp.email,
        role: employer.role,
        plan_tier: emp.plan_tier,
        calendly_url: emp.calendly_url,
    };
}
async function handleListTeamMembers(authHeader, cookieHeader) {
    var _a;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    if (supabase) {
        const { data: rows } = await supabase
            .from("employer_members")
            .select("id, employer_id, email, role, status, created_at")
            .eq("employer_id", employer.id)
            .order("created_at", { ascending: true });
        return (rows !== null && rows !== void 0 ? rows : []).map((r) => ({
            id: String(r.id),
            employer_id: String(r.employer_id),
            email: String(r.email),
            role: r.role,
            status: String(r.status),
            created_at: String(r.created_at),
        }));
    }
    return (_a = (0, store_1.getMemoryStore)().teamMembers.get(employer.id)) !== null && _a !== void 0 ? _a : [];
}
async function handleInviteTeamMember(authHeader, body, cookieHeader) {
    var _a, _b, _c;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    requireRole(employer, "owner");
    const email = ((_a = body.email) !== null && _a !== void 0 ? _a : "").trim().toLowerCase();
    if (!email.includes("@")) {
        throw new HttpError(400, "Provide a valid teammate email address.");
    }
    if (email === employer.email.toLowerCase()) {
        throw new HttpError(400, "You are already the owner of this workspace.");
    }
    const role = ((_b = body.role) !== null && _b !== void 0 ? _b : "reviewer").trim();
    if (!VALID_MEMBER_ROLES.has(role)) {
        throw new HttpError(400, "Role must be either 'recruiter' or 'reviewer'.");
    }
    if (supabase) {
        const { data: existing } = await supabase
            .from("employer_members")
            .select("id")
            .eq("employer_id", employer.id)
            .eq("email", email)
            .maybeSingle();
        if (existing) {
            throw new HttpError(409, "This teammate is already invited to your workspace.");
        }
        const { data: row, error } = await supabase
            .from("employer_members")
            .insert({
            employer_id: employer.id,
            email,
            role,
            status: "invited",
        })
            .select("*")
            .single();
        if (error || !row) {
            throw new HttpError(500, "Could not invite teammate.");
        }
        return {
            id: String(row.id),
            employer_id: String(row.employer_id),
            email: String(row.email),
            role: row.role,
            status: String(row.status),
            created_at: String(row.created_at),
        };
    }
    const store = (0, store_1.getMemoryStore)();
    const list = (_c = store.teamMembers.get(employer.id)) !== null && _c !== void 0 ? _c : [];
    if (list.some((m) => m.email.toLowerCase() === email)) {
        throw new HttpError(409, "This teammate is already invited to your workspace.");
    }
    const member = {
        id: node_crypto_1.default.randomUUID(),
        employer_id: employer.id,
        email,
        role,
        status: "invited",
        created_at: new Date().toISOString(),
    };
    store.teamMembers.set(employer.id, [...list, member]);
    recordMemoryAudit({
        employer,
        action: "team.member_invited",
        entity_type: "team_member",
        entity_id: member.id,
        summary: `Invited ${email} with role '${role}'`,
    });
    return member;
}
async function handleUpdateTeamMemberRole(authHeader, memberId, body, cookieHeader) {
    var _a, _b;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    requireRole(employer, "owner");
    const nextRole = String((_a = body.role) !== null && _a !== void 0 ? _a : "").trim();
    if (!VALID_MEMBER_ROLES.has(nextRole)) {
        throw new HttpError(400, "Role must be either 'recruiter' or 'reviewer'.");
    }
    if (supabase) {
        const { data: row } = await supabase
            .from("employer_members")
            .select("id, employer_id")
            .eq("id", memberId)
            .maybeSingle();
        if (!row || String(row.employer_id) !== employer.id) {
            throw new HttpError(404, "Workspace member not found.");
        }
        const { data: updated, error } = await supabase
            .from("employer_members")
            .update({ role: nextRole })
            .eq("id", memberId)
            .select("*")
            .single();
        if (error || !updated) {
            throw new HttpError(500, "Could not update teammate role.");
        }
        return {
            id: String(updated.id),
            employer_id: String(updated.employer_id),
            email: String(updated.email),
            role: updated.role,
            status: String(updated.status),
            created_at: String(updated.created_at),
        };
    }
    const store = (0, store_1.getMemoryStore)();
    const list = (_b = store.teamMembers.get(employer.id)) !== null && _b !== void 0 ? _b : [];
    const member = list.find((m) => m.id === memberId);
    if (!member) {
        throw new HttpError(404, "Workspace member not found.");
    }
    member.role = nextRole;
    recordMemoryAudit({
        employer,
        action: "team.role_updated",
        entity_type: "team_member",
        entity_id: member.id,
        summary: `Updated ${member.email} workspace role to '${nextRole}'`,
    });
    return member;
}
async function handleRemoveTeamMember(authHeader, memberId, cookieHeader) {
    var _a;
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    requireRole(employer, "owner");
    if (supabase) {
        const { data: row } = await supabase
            .from("employer_members")
            .select("id, employer_id")
            .eq("id", memberId)
            .maybeSingle();
        if (!row || String(row.employer_id) !== employer.id) {
            throw new HttpError(404, "Workspace member not found.");
        }
        await supabase.from("employer_members").delete().eq("id", memberId);
        return;
    }
    const store = (0, store_1.getMemoryStore)();
    const list = (_a = store.teamMembers.get(employer.id)) !== null && _a !== void 0 ? _a : [];
    const idx = list.findIndex((m) => m.id === memberId);
    if (idx === -1) {
        throw new HttpError(404, "Workspace member not found.");
    }
    const [removed] = list.splice(idx, 1);
    store.teamMembers.set(employer.id, list);
    recordMemoryAudit({
        employer,
        action: "team.member_removed",
        entity_type: "team_member",
        entity_id: memberId,
        summary: `Removed ${removed.email} from workspace`,
    });
}
async function handleListAuditLogs(authHeader, actionFilter, cookieHeader) {
    const { supabase, employer } = await authenticateEmployer(authHeader, cookieHeader);
    const filterLower = (actionFilter !== null && actionFilter !== void 0 ? actionFilter : "").trim().toLowerCase();
    if (supabase) {
        try {
            const { data } = await supabase
                .from("audit_logs")
                .select("*")
                .eq("employer_id", employer.id)
                .order("created_at", { ascending: false })
                .limit(200);
            const rows = (data !== null && data !== void 0 ? data : []).map((r) => {
                var _a;
                return ({
                    id: String(r.id),
                    employer_id: String(r.employer_id),
                    actor_email: String(r.actor_email),
                    actor_role: String(r.actor_role),
                    action: String(r.action),
                    entity_type: String(r.entity_type),
                    entity_id: (_a = r.entity_id) !== null && _a !== void 0 ? _a : null,
                    summary: String(r.summary),
                    created_at: String(r.created_at),
                });
            });
            if (!filterLower || filterLower === "all")
                return rows;
            return rows.filter((l) => l.entity_type.toLowerCase() === filterLower ||
                l.action.toLowerCase().includes(filterLower));
        }
        catch (_a) {
            return [];
        }
    }
    const logs = (0, store_1.getMemoryStore)().auditLogs.filter((l) => l.employer_id === employer.id);
    if (!filterLower || filterLower === "all") {
        return logs;
    }
    return logs.filter((l) => l.entity_type.toLowerCase() === filterLower ||
        l.action.toLowerCase().includes(filterLower));
}
async function handleExportAuditCsv(authHeader, cookieHeader) {
    const logs = await handleListAuditLogs(authHeader, null, cookieHeader);
    const header = [
        "Timestamp",
        "Actor Email",
        "Actor Role",
        "Action",
        "Entity Type",
        "Entity ID",
        "Summary",
    ]
        .map(url_1.escapeCsvCell)
        .join(",");
    const rows = logs.map((entry) => {
        var _a;
        return [
            entry.created_at,
            entry.actor_email,
            entry.actor_role,
            entry.action,
            entry.entity_type,
            (_a = entry.entity_id) !== null && _a !== void 0 ? _a : "",
            entry.summary,
        ]
            .map(url_1.escapeCsvCell)
            .join(",");
    });
    return [header, ...rows].join("\n");
}
function mapErrorToResponse(err) {
    if (err instanceof HttpError || err instanceof supabase_backend_1.AuthHttpError) {
        return { status: err.status, detail: err.message };
    }
    if (err instanceof Error) {
        console.error("[VeltrixHire API] Unhandled internal error:", err.name);
    }
    return { status: 500, detail: "Internal server error." };
}
