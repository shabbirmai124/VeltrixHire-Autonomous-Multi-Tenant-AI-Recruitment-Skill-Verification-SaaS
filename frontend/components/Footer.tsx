import Link from "next/link";
import { APP_NAME } from "@/lib/config";

export function Footer() {
  return (
    <footer className="border-t border-slate-800/80 bg-slate-950">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-6 py-6 text-xs text-slate-400 sm:flex-row sm:items-center">
        <p>
          {APP_NAME} — Autonomous Multi-Tenant AI Recruitment &amp; Skill Verification.
          Candidate resumes are encrypted at rest and never used to train public AI models.
        </p>
        <div className="flex items-center gap-5">
          <Link href="/demo" className="hover:text-white">
            Live Demo
          </Link>
          <Link href="/privacy" className="hover:text-white">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-white">
            Terms
          </Link>
        </div>
      </div>
    </footer>
  );
}
