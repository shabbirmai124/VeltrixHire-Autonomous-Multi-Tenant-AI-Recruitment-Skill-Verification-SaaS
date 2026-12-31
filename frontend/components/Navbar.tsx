"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Menu, X } from "lucide-react";
import { Wordmark } from "@/components/Wordmark";

const navigation = [
  ["/#how-it-works", "How it works"],
  ["/demo", "Live demo"],
  ["/#pricing", "Pricing"],
  ["/jobs", "Open roles"],
] as const;

export function Navbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  if (pathname.startsWith("/dashboard")) return null;

  const assessment = pathname.startsWith("/assessment");
  const application = pathname.startsWith("/jobs/");
  if (assessment || application) {
    return (
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-5 py-4 text-lg">
          {assessment ? (
            <>
              <Wordmark />
              <span className="text-right text-xs font-medium text-slate-600">Timed assessment</span>
            </>
          ) : (
            <>
              <Link href="/jobs" className="flex"><Wordmark /></Link>
              <Link href="/jobs" className="flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-brand">
                <ArrowLeft size={15} /> All roles
              </Link>
            </>
          )}
        </div>
      </header>
    );
  }

  const links = navigation.map(([href, label]) => (
    <Link
      key={href}
      href={href}
      onClick={() => setOpen(false)}
      aria-current={pathname === href ? "page" : undefined}
      className="py-2 transition-colors hover:text-brand aria-[current=page]:text-brand"
    >
      {label}
    </Link>
  ));

  return (
    <header
      className="relative z-30 border-b border-slate-200 bg-white"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <div className="site-width flex h-17 items-center justify-between gap-3 md:h-[76px]">
        <Link href="/" onClick={() => setOpen(false)} className="flex text-xl sm:text-[23px]">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="hidden gap-8 text-[15px] font-medium text-slate-700 lg:flex">
          {links}
        </nav>
        <div className="flex items-center gap-2 sm:gap-6">
          <Link href="/login" className="hidden text-[15px] font-semibold hover:text-brand sm:block">
            Sign in
          </Link>
          <Link href="/dashboard" className="primary-action gap-2 px-3 py-2 text-[13px] sm:px-[18px] sm:py-2.5 sm:text-sm">
            Workspace <ArrowUpRight size={16} className="hidden sm:block" />
          </Link>
          <button
            ref={toggle}
            type="button"
            className="rounded-md p-1.5 hover:bg-slate-100 lg:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="mobile-navigation"
            onClick={() => setOpen(!open)}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-navigation" aria-label="Mobile" className="absolute inset-x-0 top-full flex flex-col gap-1 border-y border-slate-200 bg-white px-6 py-4 font-medium shadow-lg lg:hidden">
          {links}
          <Link href="/login" onClick={() => setOpen(false)} className="py-2 sm:hidden">Sign in</Link>
          <Link href="/signup" onClick={() => setOpen(false)} className="py-2 text-brand">Start free pilot</Link>
        </nav>
      )}
    </header>
  );
}
