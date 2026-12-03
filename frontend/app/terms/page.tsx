import { APP_NAME } from "@/lib/config";

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl rounded-lg border border-slate-200 bg-white p-8 space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <p className="text-xs font-medium text-blue-700">Terms of service</p>
        <h1 className="mt-1 font-display text-2xl font-bold text-slate-950">
          {APP_NAME} Terms of Service
        </h1>
      </div>

      <div className="space-y-4 text-sm leading-relaxed text-slate-700">
        <p>
          {APP_NAME} provides automated resume extraction, semantic alignment,
          and technical skill-verification tooling to assist hiring teams. Final
          hiring decisions remain the sole responsibility of the employer
          organization.
        </p>
        <p>
          Employers are responsible for ensuring job postings comply with
          applicable employment laws. Candidates agree to submit authentic
          resumes and complete verification assessments independently without
          automated assistance.
        </p>
      </div>
    </div>
  );
}
