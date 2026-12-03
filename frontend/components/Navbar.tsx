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
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-8 px-6 py-4">
          <span className="font-display text-base font-semibold tracking-tight text-slate-950 whitespace-nowrap shrink-0">
            {APP_NAME}
          </span>
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
            Timed Technical Verification
          </span>
        </div>
      </header>
    );
  }

  if (isCandidateJobPage) {
    return (
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-8 px-6 py-4">
          <Link
            href="/jobs"
            className="font-display text-lg font-semibold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
          >
            {APP_NAME}
          </Link>
          <Link
            href="/jobs"
            className="text-sm font-medium text-slate-600 transition-colors hover:text-slate-950 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            All Open Roles
          </Link>
        </div>
      </header>
    );
  }

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-3.5">
        <Link
          href="/"
          className="font-display text-lg font-semibold tracking-tight text-slate-950 whitespace-nowrap shrink-0"
        >
          {APP_NAME}
        </Link>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          <Link
            href="/demo"
            className={`transition-colors hover:text-slate-950 hover:underline underline-offset-4 whitespace-nowrap shrink-0 ${
              pathname === "/demo" ? "text-slate-950 underline" : ""
            }`}
          >
            Live Demo
          </Link>
          <Link
            href="/jobs"
            className={`transition-colors hover:text-slate-950 hover:underline underline-offset-4 whitespace-nowrap shrink-0 ${
              pathname === "/jobs" ? "text-slate-950 underline" : ""
            }`}
          >
            Open Roles
          </Link>
          <Link
            href="/login"
            className={`transition-colors hover:text-slate-950 hover:underline underline-offset-4 whitespace-nowrap shrink-0 ${
              pathname === "/login" ? "text-slate-950 underline" : ""
            }`}
          >
            Sign In
          </Link>
          <Link
            href="/signup"
            className={`transition-colors hover:text-slate-950 hover:underline underline-offset-4 whitespace-nowrap shrink-0 ${
              pathname === "/signup" ? "text-slate-950 underline" : ""
            }`}
          >
            Start Pilot
          </Link>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <Link
            href="/dashboard"
            className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            Workspace
          </Link>
        </div>
      </div>
    </header>
  );
}
