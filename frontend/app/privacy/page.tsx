import Link from "next/link";
import { APP_NAME } from "@/lib/config";

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl rounded-lg border border-slate-200 bg-white p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <p className="text-xs font-medium text-blue-700">
          Privacy, GDPR &amp; AI governance
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-slate-950">
          {APP_NAME} Privacy Policy
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Applies to employer workspaces and candidate verification sessions.
        </p>
      </div>

      <div className="space-y-5 text-sm leading-relaxed text-slate-700">
        <section className="space-y-1.5">
          <h2 className="font-display text-base font-semibold text-slate-950">
            1. Multi-Tenant Isolation &amp; Encryption
          </h2>
          <p>
            Candidate resumes, extracted career profiles, and technical
            assessment transcripts are stored encrypted at rest in private
            storage and multi-tenant PostgreSQL tables protected by Row-Level
            Security (RLS), scoped strictly to the hiring organization.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-display text-base font-semibold text-slate-950">
            2. Zero Public Model Training
          </h2>
          <p>
            Candidate resumes and employer job specifications processed through{" "}
            {APP_NAME} are never sold to third parties and are never used to
            train public foundational models.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-display text-base font-semibold text-slate-950">
            3. Automated Screening &amp; Human-in-the-Loop Safeguards (GDPR Art. 22)
          </h2>
          <p>
            {APP_NAME} computes semantic alignment scores, structured skill
            summaries, and assessment rubric feedback to assist recruiting teams.
            Scores are advisory decision-support signals only; employers remain
            responsible for human review and final hiring decisions, and
            candidates may request human reconsideration from the hiring
            organization at any time.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-display text-base font-semibold text-slate-950">
            4. Assessment Integrity Signals
          </h2>
          <p>
            During timed technical verification rooms, {APP_NAME} records only
            browser tab-focus loss counts, large external text-paste counts, and
            server-synced elapsed time. No webcam, microphone, screen-recording,
            or background biometric surveillance is collected.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-display text-base font-semibold text-slate-950">
            5. Private Signed Access, Retention &amp; Candidate Rights
          </h2>
          <p>
            Uploaded resume files are stored in a private bucket and exposed
            strictly to authorized workspace members via 60-second time-limited
            signed download URLs. Under GDPR Article 6 (consent and legitimate
            recruiting interest) and applicable privacy laws, candidates may
            request access, correction, export, or erasure of their application
            records directly through the hiring organization.
          </p>
        </section>
      </div>

      <div className="border-t border-slate-200 pt-4 text-xs text-slate-500">
        See also our{" "}
        <Link
          href="/terms"
          className="font-medium text-blue-700 underline underline-offset-2"
        >
          Terms of Service
        </Link>
        .
      </div>
    </div>
  );
}
