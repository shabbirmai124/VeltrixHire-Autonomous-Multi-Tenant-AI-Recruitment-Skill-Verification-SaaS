import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  sendAssessmentInviteEmail,
  sendShortlistAlertEmail,
} from "@/lib/server/email";
import {
  checkSlidingWindowRateLimit,
  extractClientIp,
  resetRateLimitStore,
} from "@/lib/server/rate-limit";

describe("rate limiting and transactional email helpers", () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it("extracts client IP safely from x-forwarded-for or x-real-ip headers", () => {
    const h1 = new Headers({ "x-forwarded-for": "203.0.113.42, 10.0.0.1" });
    assert.equal(extractClientIp(h1), "203.0.113.42");

    const h2 = new Headers({ "x-real-ip": "198.51.100.7" });
    assert.equal(extractClientIp(h2), "198.51.100.7");

    const h3 = new Headers();
    assert.equal(extractClientIp(h3), "127.0.0.1");
  });

  it("enforces sliding-window request ceilings and recovers once window expires", () => {
    const t0 = 1_700_000_000_000;
    const r1 = checkSlidingWindowRateLimit("apply:1.2.3.4", 2, 60_000, t0);
    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 1);

    const r2 = checkSlidingWindowRateLimit("apply:1.2.3.4", 2, 60_000, t0 + 1000);
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 0);

    const r3 = checkSlidingWindowRateLimit("apply:1.2.3.4", 2, 60_000, t0 + 2000);
    assert.equal(r3.allowed, false);
    assert.equal(r3.remaining, 0);
    assert.ok(r3.retryAfterSeconds >= 58);

    // Different bucket stays unblocked
    const other = checkSlidingWindowRateLimit("apply:5.6.7.8", 2, 60_000, t0 + 2000);
    assert.equal(other.allowed, true);

    // Original bucket recovers after window passes
    const recovered = checkSlidingWindowRateLimit(
      "apply:1.2.3.4",
      2,
      60_000,
      t0 + 60_001
    );
    assert.equal(recovered.allowed, true);
  });

  it("no-ops cleanly when RESEND_API_KEY is not configured", async () => {
    const prevKey = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    try {
      const invite = await sendAssessmentInviteEmail({
        candidateEmail: "candidate@example.com",
        candidateName: "Nadia Rahman",
        companyName: "Acme Cloud Systems",
        jobTitle: "Senior Backend Engineer",
        matchScore: 84.5,
        assessmentUrl: "/assessment/123",
      });
      assert.equal(invite.sent, false);
      assert.equal(invite.reason, "resend_not_configured");

      const alert = await sendShortlistAlertEmail({
        employerEmail: "talent@acmecloud.dev",
        companyName: "Acme Cloud Systems",
        jobTitle: "Senior Backend Engineer",
        candidateName: "Nadia Rahman",
        finalScore: 88.4,
        technicalScore: 91.3,
      });
      assert.equal(alert.sent, false);
      assert.equal(alert.reason, "resend_not_configured");
    } finally {
      if (prevKey !== undefined) {
        process.env.RESEND_API_KEY = prevKey;
      }
    }
  });
});
