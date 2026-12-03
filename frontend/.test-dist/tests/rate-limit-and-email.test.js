"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const email_1 = require("@/lib/server/email");
const rate_limit_1 = require("@/lib/server/rate-limit");
(0, node_test_1.describe)("rate limiting and transactional email helpers", () => {
    (0, node_test_1.beforeEach)(() => {
        (0, rate_limit_1.resetRateLimitStore)();
    });
    (0, node_test_1.it)("extracts client IP safely from x-forwarded-for or x-real-ip headers", () => {
        const h1 = new Headers({ "x-forwarded-for": "203.0.113.42, 10.0.0.1" });
        strict_1.default.equal((0, rate_limit_1.extractClientIp)(h1), "203.0.113.42");
        const h2 = new Headers({ "x-real-ip": "198.51.100.7" });
        strict_1.default.equal((0, rate_limit_1.extractClientIp)(h2), "198.51.100.7");
        const h3 = new Headers();
        strict_1.default.equal((0, rate_limit_1.extractClientIp)(h3), "127.0.0.1");
    });
    (0, node_test_1.it)("enforces sliding-window request ceilings and recovers once window expires", () => {
        const t0 = 1700000000000;
        const r1 = (0, rate_limit_1.checkSlidingWindowRateLimit)("apply:1.2.3.4", 2, 60000, t0);
        strict_1.default.equal(r1.allowed, true);
        strict_1.default.equal(r1.remaining, 1);
        const r2 = (0, rate_limit_1.checkSlidingWindowRateLimit)("apply:1.2.3.4", 2, 60000, t0 + 1000);
        strict_1.default.equal(r2.allowed, true);
        strict_1.default.equal(r2.remaining, 0);
        const r3 = (0, rate_limit_1.checkSlidingWindowRateLimit)("apply:1.2.3.4", 2, 60000, t0 + 2000);
        strict_1.default.equal(r3.allowed, false);
        strict_1.default.equal(r3.remaining, 0);
        strict_1.default.ok(r3.retryAfterSeconds >= 58);
        // Different bucket stays unblocked
        const other = (0, rate_limit_1.checkSlidingWindowRateLimit)("apply:5.6.7.8", 2, 60000, t0 + 2000);
        strict_1.default.equal(other.allowed, true);
        // Original bucket recovers after window passes
        const recovered = (0, rate_limit_1.checkSlidingWindowRateLimit)("apply:1.2.3.4", 2, 60000, t0 + 60001);
        strict_1.default.equal(recovered.allowed, true);
    });
    (0, node_test_1.it)("no-ops cleanly when RESEND_API_KEY is not configured", async () => {
        const prevKey = process.env.RESEND_API_KEY;
        delete process.env.RESEND_API_KEY;
        try {
            const invite = await (0, email_1.sendAssessmentInviteEmail)({
                candidateEmail: "candidate@example.com",
                candidateName: "Nadia Rahman",
                companyName: "Acme Cloud Systems",
                jobTitle: "Senior Backend Engineer",
                matchScore: 84.5,
                assessmentUrl: "/assessment/123",
            });
            strict_1.default.equal(invite.sent, false);
            strict_1.default.equal(invite.reason, "resend_not_configured");
            const alert = await (0, email_1.sendShortlistAlertEmail)({
                employerEmail: "talent@acmecloud.dev",
                companyName: "Acme Cloud Systems",
                jobTitle: "Senior Backend Engineer",
                candidateName: "Nadia Rahman",
                finalScore: 88.4,
                technicalScore: 91.3,
            });
            strict_1.default.equal(alert.sent, false);
            strict_1.default.equal(alert.reason, "resend_not_configured");
        }
        finally {
            if (prevKey !== undefined) {
                process.env.RESEND_API_KEY = prevKey;
            }
        }
    });
});
