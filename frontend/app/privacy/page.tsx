import { APP_NAME } from "@/lib/config";

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 rounded-lg border border-hairline bg-surface p-8">
      <div className="border-b border-hairline pb-4">
        <p className="text-xs font-medium text-brand">
          Privacy &amp; data security
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-ink">
          {APP_NAME} Privacy Policy
        </h1>
      </div>

      <div className="space-y-4 text-sm leading-relaxed text-ink-secondary">
        <p>
          Candidate resumes, extracted career profiles, and technical assessment
          transcripts are stored encrypted at rest in private storage and
          multi-tenant PostgreSQL tables protected by Row-Level Security (RLS).
        </p>
        <p>
          <strong className="text-ink">Zero public model training:</strong>{" "}
          Candidate resumes and employer job specifications processed through{" "}
          {APP_NAME} are never sold to third parties and are never used to train
          public foundational models.
        </p>
        <p>
          <strong className="text-ink">Private signed access:</strong>{" "}
          Uploaded resume files are stored in a private bucket and exposed
          strictly to the owning employer via 60-second time-limited signed
          download URLs.
        </p>
      </div>
    </div>
  );
}
