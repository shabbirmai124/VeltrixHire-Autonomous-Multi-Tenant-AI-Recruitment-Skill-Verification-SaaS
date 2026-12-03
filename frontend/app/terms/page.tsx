import Link from "next/link";
import { APP_NAME } from "@/lib/config";

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl rounded-lg border border-slate-200 bg-white p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <p className="text-xs font-medium text-blue-700">
          Terms of service &amp; compliance
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-slate-950">
          {APP_NAME} Terms of Service
        </h1>
      </div>

      <div className="space-y-5 text-sm leading-relaxed text-slate-700">
        <section className="space-y-1.5">
          <h2 className="font-display text-base font-semibold text-slate-950">
            1. Advisory Decision Support &amp; Human Oversight
          </h2>
          <p>
            {APP_NAME} provides automated resume extraction, semantic alignment,
            and technical skill-verification tooling to assist hiring teams.
            Employer organizations must maintain human oversight and must not
            rely solely on automated scores without human review where
            prohibited by applicable employment or data protection law.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-display text-base font-semibold text-slate-950">
            2. Equal Employment Opportunity &amp; Fair Hiring Compliance
          </h2>
          <p>
            Employers are solely responsible for ensuring job specifications,
            pass thresholds, and hiring criteria comply with applicable
            anti-discrimination and equal-employment regulations (including EEOC
            guidelines and local labor laws) and relate strictly to job-relevant
            technical qualifications.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-display text-base font-semibold text-slate-950">
            3. Candidate Authenticity &amp; Assessment Integrity
          </h2>
          <p>
            Candidates agree to submit truthful resumes and complete timed
            verification assessments independently without unauthorized third-party
            or automated assistance. Deliberate circumvention of sandbox or
            integrity controls may result in disqualification by the employer.
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="font-display text-base font-semibold text-slate-950">
            4. Workspace Security &amp; Acceptable Use
          </h2>
          <p>
            Employers must manage team RBAC roles (Owner, Recruiter, Reviewer)
            appropriately and safeguard candidate personal data in accordance
            with our{" "}
            <Link
              href="/privacy"
              className="font-medium text-blue-700 underline underline-offset-2"
            >
              Privacy Policy
            </Link>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
