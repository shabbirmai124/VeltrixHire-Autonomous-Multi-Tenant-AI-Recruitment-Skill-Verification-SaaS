import { FileCheck2 } from "lucide-react";
import { APP_NAME } from "@/lib/config";

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-slate-800 bg-slate-900/50 p-8">
      <div className="flex items-center gap-2.5 text-indigo-400">
        <FileCheck2 className="h-5 w-5" />
        <span className="text-xs font-semibold uppercase tracking-wide">
          Terms of Service
        </span>
      </div>
      <h1 className="text-2xl font-bold text-white">{APP_NAME} Terms of Service</h1>
      <div className="space-y-4 text-sm leading-relaxed text-slate-300">
        <p>
          {APP_NAME} provides automated resume extraction, semantic matching, and
          technical skill-verification tooling to assist hiring teams. Final hiring
          decisions remain the sole responsibility of the employer organization.
        </p>
        <p>
          Employers are responsible for ensuring job postings comply with applicable
          employment laws. Candidates agree to submit authentic resumes and complete
          verification assessments independently without automated bots.
        </p>
      </div>
    </div>
  );
}
