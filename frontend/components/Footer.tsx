import Link from "next/link";
import { APP_NAME } from "@/lib/config";

export function Footer() {
  return (
    <footer className="border-t border-hairline bg-surface">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-6 py-6 text-xs text-ink-muted sm:flex-row sm:items-center">
        <p>
          {APP_NAME} · Multi-tenant technical recruiting and skill verification.
          Candidate resumes remain encrypted and private.
        </p>
        <div className="flex items-center gap-6 shrink-0">
          <Link
            href="/demo"
            className="transition-colors hover:text-ink hover:underline underline-offset-4 whitespace-nowrap"
          >
            Live Demo
          </Link>
          <Link
            href="/jobs"
            className="transition-colors hover:text-ink hover:underline underline-offset-4 whitespace-nowrap"
          >
            Open Roles
          </Link>
          <Link
            href="/privacy"
            className="transition-colors hover:text-ink hover:underline underline-offset-4 whitespace-nowrap"
          >
            Privacy
          </Link>
          <Link
            href="/terms"
            className="transition-colors hover:text-ink hover:underline underline-offset-4 whitespace-nowrap"
          >
            Terms
          </Link>
        </div>
      </div>
    </footer>
  );
}
