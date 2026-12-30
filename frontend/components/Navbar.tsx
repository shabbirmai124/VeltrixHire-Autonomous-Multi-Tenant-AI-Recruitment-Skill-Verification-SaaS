"use client";

import Link from "next/link";
import { BrandMark } from "@/components/BrandMark";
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
      <header className="border-b border-hairline bg-rail">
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
      <header className="border-b border-hairline bg-rail">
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
    <header className="border-b border-hairline bg-rail">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <Link href="/" onClick={() => setOpen(false)}
          className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight text-ink">
          <BrandMark />
          {APP_NAME}
        </Link>
        <nav id="main-nav" aria-label="Main"
          className={`order-last w-full flex-col gap-1 text-sm font-medium text-ink-secondary md:order-none md:flex md:w-auto md:flex-row md:items-center md:gap-5 lg:gap-8 ${open ? "flex" : "hidden"}`}>
          {links.map(([href, label]) => (
            <Link key={href} href={href} onClick={() => setOpen(false)}
              aria-current={pathname === href ? "page" : undefined}
              className="py-2 hover:text-brand aria-[current=page]:text-brand">{label}</Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/dashboard" onClick={() => setOpen(false)}
            className="rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-on-brand hover:bg-brand-hover">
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
