"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEMO_ACCOUNT_PASSWORD = exports.DEMO_ACCOUNT_EMAIL = void 0;
exports.getMemoryStore = getMemoryStore;
exports.resetMemoryStore = resetMemoryStore;
exports.toLeaderboardCandidate = toLeaderboardCandidate;
const node_crypto_1 = __importDefault(require("node:crypto"));
const demo_data_1 = require("@/lib/server/demo-data");
const vector_1 = require("@/lib/server/vector");
exports.DEMO_ACCOUNT_EMAIL = "demo@acmecloud.dev";
exports.DEMO_ACCOUNT_PASSWORD = ((_a = process.env.DEMO_ACCOUNT_PASSWORD) === null || _a === void 0 ? void 0 : _a.trim()) ||
    node_crypto_1.default.randomBytes(16).toString("hex");
function hashDemoPassword(password) {
    const salt = node_crypto_1.default.randomBytes(16).toString("hex");
    const hash = node_crypto_1.default.scryptSync(password, salt, 64).toString("hex");
    return { salt, hash };
}
function seedPendingQuestions(jobTitle) {
    return [
        {
            id: 1,
            question: `In a high-throughput ${jobTitle} service, how do you enforce backpressure and bounded queues without dropping critical state?`,
            expected_concepts: [
                "bounded queue",
                "429 Retry-After",
                "circuit breaker",
                "durability",
            ],
        },
        {
            id: 2,
            question: "How do you design idempotency keys and database constraints so concurrent client retries never trigger duplicate side effects?",
            expected_concepts: [
                "idempotency key",
                "unique index",
                "transaction",
                "retry",
            ],
        },
        {
            id: 3,
            question: "Describe how WAL durability, vector HNSW tuning, and defense-in-depth multi-tenant isolation fit together in production.",
            expected_concepts: ["WAL", "pgvector", "HNSW", "RLS"],
        },
    ];
}
function seedMemoryStore() {
    var _a, _b, _c, _d, _e, _f, _g;
    const demo = (0, demo_data_1.buildDemoWorkspace)();
    const employers = new Map();
    const accounts = new Map();
    const jobs = new Map();
    const applications = new Map();
    const assessments = new Map();
    const notes = new Map();
    const teamMembers = new Map();
    const auditLogs = [];
    const demoCreds = hashDemoPassword(exports.DEMO_ACCOUNT_PASSWORD);
    accounts.set(exports.DEMO_ACCOUNT_EMAIL, {
        id: demo_data_1.DEMO_EMPLOYER_ID,
        employer_id: demo_data_1.DEMO_EMPLOYER_ID,
        email: exports.DEMO_ACCOUNT_EMAIL,
        company_name: demo.company_name,
        role: "owner",
        password_salt: demoCreds.salt,
        password_hash: demoCreds.hash,
        created_at: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
    });
    const totalSeededApplicants = demo.jobs.reduce((acc, j) => acc + j.applicant_count, 0);
    for (const job of demo.jobs) {
        employers.set(job.employer_id, {
            id: job.employer_id,
            company_name: job.company_name,
            email: exports.DEMO_ACCOUNT_EMAIL,
            plan_tier: "pro_monthly",
            max_screenings: 9999,
            screenings_used: totalSeededApplicants,
            calendly_url: "https://calendly.com/acme-cloud/engineering-final",
        });
        const embedInput = `${job.title} (${job.experience_level})\nSkills: ${job.required_skills.join(", ")}\n${job.description}`;
        jobs.set(job.id, Object.assign(Object.assign({}, job), { pass_threshold: (_a = job.pass_threshold) !== null && _a !== void 0 ? _a : 70, assessment_minutes: (_b = job.assessment_minutes) !== null && _b !== void 0 ? _b : 12, job_embedding: (0, vector_1.deterministicEmbedding)(embedInput) }));
        const board = demo.leaderboards[job.id];
        if (board) {
            for (const c of board.candidates) {
                const resumeSummary = `${c.candidate_name} ${c.extracted_skills.join(" ")} ${(_c = c.strongest_project) !== null && _c !== void 0 ? _c : ""} ${(_d = c.education) !== null && _d !== void 0 ? _d : ""}`;
                applications.set(c.id, {
                    id: c.id,
                    job_id: job.id,
                    candidate_name: c.candidate_name,
                    candidate_email: c.candidate_email,
                    linkedin_github_url: c.linkedin_github_url,
                    resume_storage_path: null,
                    resume_text: resumeSummary,
                    years_of_experience: c.years_of_experience,
                    strongest_project: c.strongest_project,
                    education: c.education,
                    extracted_skills: c.extracted_skills,
                    resume_embedding: (0, vector_1.deterministicEmbedding)(resumeSummary),
                    semantic_similarity: c.semantic_similarity,
                    rubric_score: c.rubric_score,
                    match_score: c.match_score,
                    technical_score: c.technical_score,
                    final_score: c.final_score,
                    matched_strengths: c.matched_strengths,
                    missing_gaps: c.missing_gaps,
                    ai_reasoning_summary: c.ai_reasoning_summary,
                    ai_latency_ms: c.ai_latency_ms,
                    stage: c.stage,
                    created_at: c.created_at,
                });
                const limitSecs = ((_e = job.assessment_minutes) !== null && _e !== void 0 ? _e : 12) * 60;
                if (c.assessment_status === "pending") {
                    assessments.set(c.id, {
                        application_id: c.id,
                        questions: seedPendingQuestions(job.title),
                        answers: [],
                        question_evaluations: [],
                        sandbox_language: "python",
                        sandbox_code: null,
                        sandbox_output: null,
                        assessment_started_at: null,
                        submitted_at: null,
                        time_limit_seconds: limitSecs,
                        time_taken_seconds: null,
                        tab_switches: 0,
                        paste_burst_count: 0,
                        overtime_flagged: false,
                        technical_score: 0,
                        grading_feedback: null,
                        status: "pending",
                    });
                }
                else if (c.assessment_status) {
                    assessments.set(c.id, {
                        application_id: c.id,
                        questions: c.question_evaluations.map((q) => ({
                            id: q.question_id,
                            question: q.question,
                            expected_concepts: ["architecture", "tradeoffs"],
                        })),
                        answers: c.question_evaluations.map((q) => ({
                            question_id: q.question_id,
                            answer: q.answer,
                        })),
                        question_evaluations: c.question_evaluations.map((q) => ({
                            question_id: q.question_id,
                            score: q.score,
                            critique: q.critique,
                        })),
                        sandbox_language: "python",
                        sandbox_code: null,
                        sandbox_output: null,
                        assessment_started_at: c.created_at,
                        submitted_at: c.created_at,
                        time_limit_seconds: limitSecs,
                        time_taken_seconds: c.time_taken_seconds,
                        tab_switches: c.tab_switches,
                        paste_burst_count: c.paste_burst_count,
                        overtime_flagged: c.overtime_flagged,
                        technical_score: c.technical_score,
                        grading_feedback: c.grading_feedback,
                        status: "graded",
                    });
                }
            }
        }
    }
    auditLogs.push({
        id: "44444444-4444-4444-8444-444444444401",
        employer_id: demo_data_1.DEMO_EMPLOYER_ID,
        actor_email: exports.DEMO_ACCOUNT_EMAIL,
        actor_role: "owner",
        action: "job.created",
        entity_type: "job",
        entity_id: (_g = (_f = demo.jobs[0]) === null || _f === void 0 ? void 0 : _f.id) !== null && _g !== void 0 ? _g : null,
        summary: "Published Senior Backend & AI Engineer role pipeline",
        created_at: new Date(Date.now() - 47 * 3600 * 1000).toISOString(),
    }, {
        id: "44444444-4444-4444-8444-444444444402",
        employer_id: demo_data_1.DEMO_EMPLOYER_ID,
        actor_email: exports.DEMO_ACCOUNT_EMAIL,
        actor_role: "owner",
        action: "candidate.stage_changed",
        entity_type: "application",
        entity_id: "22222222-2222-4222-8222-222222222201",
        summary: "Shortlisted Arif Hasan after 94.0 composite score verification",
        created_at: new Date(Date.now() - 20 * 3600 * 1000).toISOString(),
    }, {
        id: "44444444-4444-4444-8444-444444444403",
        employer_id: demo_data_1.DEMO_EMPLOYER_ID,
        actor_email: exports.DEMO_ACCOUNT_EMAIL,
        actor_role: "owner",
        action: "workspace.settings_updated",
        entity_type: "workspace",
        entity_id: demo_data_1.DEMO_EMPLOYER_ID,
        summary: "Configured auto-booking calendar link for scores >= 80",
        created_at: new Date(Date.now() - 12 * 3600 * 1000).toISOString(),
    });
    return {
        employers,
        accounts,
        jobs,
        applications,
        assessments,
        notes,
        traces: [],
        teamMembers,
        billingRequests: [],
        auditLogs,
    };
}
function getMemoryStore() {
    if (!globalThis.__veltrixMemoryStore) {
        globalThis.__veltrixMemoryStore = seedMemoryStore();
    }
    return globalThis.__veltrixMemoryStore;
}
function resetMemoryStore() {
    globalThis.__veltrixMemoryStore = seedMemoryStore();
    return globalThis.__veltrixMemoryStore;
}
function toLeaderboardCandidate(app, assess) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j;
    const qMap = new Map(((_a = assess === null || assess === void 0 ? void 0 : assess.questions) !== null && _a !== void 0 ? _a : []).map((q) => [q.id, q.question]));
    const aMap = new Map(((_b = assess === null || assess === void 0 ? void 0 : assess.answers) !== null && _b !== void 0 ? _b : []).map((a) => [a.question_id, a.answer]));
    const evals = ((_c = assess === null || assess === void 0 ? void 0 : assess.question_evaluations) !== null && _c !== void 0 ? _c : []).map((ev) => ({
        question_id: ev.question_id,
        question: qMap.get(ev.question_id) || `Question ${ev.question_id}`,
        answer: aMap.get(ev.question_id) || "",
        score: ev.score,
        critique: ev.critique,
    }));
    return {
        id: app.id,
        candidate_name: app.candidate_name,
        candidate_email: app.candidate_email,
        linkedin_github_url: app.linkedin_github_url,
        years_of_experience: app.years_of_experience,
        strongest_project: app.strongest_project,
        education: app.education,
        extracted_skills: app.extracted_skills,
        semantic_similarity: app.semantic_similarity,
        rubric_score: app.rubric_score,
        match_score: app.match_score,
        technical_score: app.technical_score,
        final_score: app.final_score,
        matched_strengths: app.matched_strengths,
        missing_gaps: app.missing_gaps,
        ai_reasoning_summary: app.ai_reasoning_summary,
        ai_latency_ms: app.ai_latency_ms,
        stage: app.stage,
        has_resume_pdf: Boolean(app.resume_storage_path),
        assessment_status: (_d = assess === null || assess === void 0 ? void 0 : assess.status) !== null && _d !== void 0 ? _d : null,
        tab_switches: (_e = assess === null || assess === void 0 ? void 0 : assess.tab_switches) !== null && _e !== void 0 ? _e : 0,
        paste_burst_count: (_f = assess === null || assess === void 0 ? void 0 : assess.paste_burst_count) !== null && _f !== void 0 ? _f : 0,
        overtime_flagged: (_g = assess === null || assess === void 0 ? void 0 : assess.overtime_flagged) !== null && _g !== void 0 ? _g : false,
        time_taken_seconds: (_h = assess === null || assess === void 0 ? void 0 : assess.time_taken_seconds) !== null && _h !== void 0 ? _h : null,
        grading_feedback: (_j = assess === null || assess === void 0 ? void 0 : assess.grading_feedback) !== null && _j !== void 0 ? _j : null,
        question_evaluations: evals,
        created_at: app.created_at,
    };
}
