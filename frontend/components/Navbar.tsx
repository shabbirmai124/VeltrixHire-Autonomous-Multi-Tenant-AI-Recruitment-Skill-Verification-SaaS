"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { APP_NAME } from "@/lib/config";

const links = [
  ["/demo", "Live demo"],
  ["/#pricing", "Pricing"],
  ["/#licensing", "Licensing"],
  ["/jobs", "Open roles"],
  ["/login", "Sign in"],
];

export function Navbar() {
  const [open, setOpen] = useState(false);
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
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <Link href="/" onClick={() => setOpen(false)}
          className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight text-slate-950">
          <svg aria-hidden="true" viewBox="0 0 32 32" className="size-8">
            <rect width="32" height="32" rx="9" fill="#1d4ed8" />
            <path d="m7 10 8 14 10-17" fill="none" stroke="white" strokeWidth="4" strokeLinejoin="round" />
            <path d="m16 8 3 5" stroke="#93c5fd" strokeWidth="4" />
          </svg>
          {APP_NAME}
        </Link>
        <nav id="main-nav" aria-label="Main"
          className={`order-last w-full flex-col gap-1 text-sm font-medium text-slate-600 md:order-none md:flex md:w-auto md:flex-row md:items-center md:gap-5 lg:gap-8 ${open ? "flex" : "hidden"}`}>
          {links.map(([href, label]) => (
            <Link key={href} href={href} onClick={() => setOpen(false)}
              aria-current={pathname === href ? "page" : undefined}
              className="py-2 hover:text-blue-700 aria-[current=page]:text-blue-700">{label}</Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/dashboard" onClick={() => setOpen(false)}
            className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800">
            Workspace
          </Link>
          <button type="button" className="p-2 md:hidden" aria-expanded={open}
            aria-controls="main-nav" aria-label={open ? "Close navigation" : "Open navigation"}
            onClick={() => setOpen(!open)}>
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
    </header>
  );
}
