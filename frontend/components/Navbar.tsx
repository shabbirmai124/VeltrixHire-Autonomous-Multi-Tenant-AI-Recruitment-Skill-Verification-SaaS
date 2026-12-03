"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { APP_NAME } from "@/lib/config";

export function Navbar() {
  const pathname = usePathname();
  const isDashboard = pathname.startsWith("/dashboard");
  const isAssessment = pathname.startsWith("/assessment");
  const isCandidateJobPage = pathname.startsWith("/jobs/");

  if (isDashboard) {
    return null;
  }

  if (isAssessment) {
    return (
      <header className="border-b border-hairline bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-8 px-6 py-4">
          <span className="font-display text-base font-semibold tracking-tight text-ink whitespace-nowrap shrink-0">
            {APP_NAME}
          </span>
          <span className="text-xs font-medium text-ink-muted whitespace-nowrap shrink-0">
            Timed Technical Verification
          </span>
        </div>
      </header>
    );
  }

  if (isCandidateJobPage) {
    return (
      <header className="border-b border-hairline bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-8 px-6 py-4">
          <Link
            href="/jobs"
            className="font-display text-lg font-semibold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            {APP_NAME}
          </Link>
          <Link
            href="/jobs"
            className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink hover:underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            All Open Roles
          </Link>
        </div>
      </header>
    );
  }

  return (
    <header className="border-b border-hairline bg-surface">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-3.5">
        <Link
          href="/"
          className="font-display text-lg font-semibold tracking-tight text-ink whitespace-nowrap shrink-0"
        >
          {APP_NAME}
        </Link>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-ink-secondary">
          <Link
            href="/demo"
            className={`transition-colors hover:text-ink hover:underline underline-offset-4 whitespace-nowrap shrink-0 ${
              pathname === "/demo" ? "text-ink underline" : ""
            }`}
          >
            Live Demo
          </Link>
          <Link
            href="/jobs"
            className={`transition-colors hover:text-ink hover:underline underline-offset-4 whitespace-nowrap shrink-0 ${
              pathname === "/jobs" ? "text-ink underline" : ""
            }`}
          >
            Open Roles
          </Link>
          <Link
            href="/login"
            className={`transition-colors hover:text-ink hover:underline underline-offset-4 whitespace-nowrap shrink-0 ${
              pathname === "/login" ? "text-ink underline" : ""
            }`}
          >
            Sign In
          </Link>
          <Link
            href="/signup"
            className={`transition-colors hover:text-ink hover:underline underline-offset-4 whitespace-nowrap shrink-0 ${
              pathname === "/signup" ? "text-ink underline" : ""
            }`}
          >
            Start Pilot
          </Link>
        </nav>

        <div className="flex items-center gap-4 shrink-0">
          <Link
            href="/demo"
            className="md:hidden text-sm font-medium text-ink-secondary hover:text-ink whitespace-nowrap shrink-0"
          >
            Demo
          </Link>
          <Link
            href="/dashboard"
            className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover whitespace-nowrap shrink-0"
          >
            Workspace
          </Link>
        </div>
      </div>
    </header>
  );
}
