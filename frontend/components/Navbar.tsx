"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Cpu } from "lucide-react";
import { APP_NAME } from "@/lib/config";

export function Navbar() {
  const pathname = usePathname();
  const isAssessment = pathname.startsWith("/assessment");
  const isCandidateJobPage = pathname.startsWith("/jobs/");

  if (isAssessment) {
    return (
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
              <Cpu className="h-4 w-4" />
            </span>
            <span className="text-sm font-semibold tracking-tight text-white">
              {APP_NAME} · Skill Verification Session
            </span>
          </div>
          <span className="rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-400">
            Proctored Room
          </span>
        </div>
      </header>
    );
  }

  if (isCandidateJobPage) {
    return (
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/jobs" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
              <Cpu className="h-5 w-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-white">
              {APP_NAME}
            </span>
          </Link>
          <Link
            href="/jobs"
            className="text-sm font-medium text-slate-300 transition hover:text-white"
          >
            All Open Roles
          </Link>
        </div>
      </header>
    );
  }

  return (
    <header className="border-b border-slate-800/80 bg-slate-950/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
            <Cpu className="h-5 w-5" />
          </span>
          <span className="text-lg font-semibold tracking-tight text-white">
            {APP_NAME}
          </span>
        </Link>

        <nav className="flex flex-wrap items-center gap-4 text-sm font-medium text-slate-300 sm:gap-5">
          <Link href="/demo" className="transition hover:text-white">
            Live Demo
          </Link>
          <Link href="/jobs" className="transition hover:text-white">
            Open Jobs
          </Link>
          <Link href="/login" className="transition hover:text-white">
            Employer Login
          </Link>
          <Link
            href="/dashboard"
            className="rounded-lg bg-indigo-600 px-3.5 py-2 text-white transition hover:bg-indigo-500"
          >
            Workspace
          </Link>
        </nav>
      </div>
    </header>
  );
}
