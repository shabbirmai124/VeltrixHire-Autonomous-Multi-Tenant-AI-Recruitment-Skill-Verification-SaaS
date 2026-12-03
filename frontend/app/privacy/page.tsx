import { ShieldCheck } from "lucide-react";
import { APP_NAME } from "@/lib/config";

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-slate-800 bg-slate-900/50 p-8">
      <div className="flex items-center gap-2.5 text-indigo-400">
        <ShieldCheck className="h-5 w-5" />
        <span className="text-xs font-semibold uppercase tracking-wide">
          Privacy &amp; Data Security
        </span>
      </div>
      <h1 className="text-2xl font-bold text-white">{APP_NAME} Privacy Policy</h1>
      <div className="space-y-4 text-sm leading-relaxed text-slate-300">
        <p>
          Candidate resumes (PDFs), extracted career profiles, and technical assessment
          transcripts are stored encrypted at rest in private Supabase Storage and
          PostgreSQL instances protected by Row-Level Security (RLS).
        </p>
        <p>
          <strong>Zero Public Model Training:</strong> Candidate resumes and employer
          job specifications processed through {APP_NAME} are never sold to third
          parties and are never used to train public foundational AI models.
        </p>
        <p>
          <strong>Private Signed Access:</strong> Uploaded resume PDFs are stored in a
          private bucket and exposed strictly to the owning employer via 60-second
          time-limited signed download URLs.
        </p>
      </div>
    </div>
  );
}
