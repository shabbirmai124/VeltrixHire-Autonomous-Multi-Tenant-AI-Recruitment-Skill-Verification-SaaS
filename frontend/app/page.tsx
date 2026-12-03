import Link from "next/link";
import {
  ArrowRight,
  Check,
  Database,
  FileText,
  Play,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { SystemHealthCard } from "@/components/SystemHealthCard";
import { APP_NAME } from "@/lib/config";

const pillars = [
  {
    icon: FileText,
    title: "1. Prompt-Injection-Safe PDF Parsing",
    description:
      "FastAPI + PyMuPDF extracts raw CV text, isolates untrusted resumes in XML tags, and maps facts to strict Pydantic JSON.",
  },
  {
    icon: Database,
    title: "2. Hybrid pgvector + Rubric Ranking",
    description:
      "768-dim Gemini embeddings stored in PostgreSQL pgvector combine semantic similarity (25%) with deterministic rubric scoring (75%).",
  },
  {
    icon: Sparkles,
    title: "3. Autonomous 12-Min Skill Agent",
    description:
      "Candidates scoring >= 70 enter a proctored test room with 3 tailored debugging scenarios built from their own CV claims.",
  },
  {
    icon: ShieldCheck,
    title: "4. Multi-Tenant Leaderboard & RLS",
    description:
      "Row-Level Security isolated employer workspaces rank talent by composite score (40% CV + 60% Test) with 60s signed PDF downloads.",
  },
];

export default function HomePage() {
  return (
    <div className="space-y-12">
      <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/50 p-8 sm:p-12">
        <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
          Autonomous Multi-Tenant B2B AI Recruitment SaaS
        </div>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-5xl">
          Hire the Top 5% of{" "}
          <span className="text-indigo-400">Skill-Verified</span> Talent
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
          {APP_NAME} parses PDF resumes with zero regex fragility, ranks alignment
          via semantic <code className="font-mono text-indigo-300">pgvector</code>{" "}
          search, and automatically runs a 12-minute anti-cheat technical verification
          tailored to each candidate&apos;s actual projects.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3.5">
          <Link
            href="/demo"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 transition hover:bg-indigo-500"
          >
            <Play className="h-4 w-4" />
            Explore Live Interactive Demo (No Signup)
          </Link>
          <Link
            href="/signup"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-5 py-3 text-sm font-semibold text-slate-200 transition hover:bg-slate-800"
          >
            Start Free Pilot
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/jobs"
            className="inline-flex items-center gap-2 rounded-lg px-4 py-3 text-sm font-medium text-slate-300 transition hover:text-white"
          >
            Browse Open Jobs
          </Link>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-white">
          Core Engineering Architecture
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {pillars.map(({ icon: Icon, title, description }) => (
            <div
              key={title}
              className="rounded-xl border border-slate-800 bg-slate-900/40 p-5"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-400">
                <Icon className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-base font-semibold text-white">
                {title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
                {description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Dual-Currency SaaS Pricing */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Transparent B2B SaaS Pricing
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Built for both global remote startups and growing engineering teams in Bangladesh.
          </p>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
            <h3 className="text-base font-semibold text-white">Free Pilot</h3>
            <p className="mt-2 text-3xl font-bold text-white">
              $0 <span className="text-sm font-normal text-slate-400">/ 14-day pilot</span>
            </p>
            <ul className="mt-4 space-y-2 text-sm text-slate-300">
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-400" />1 active job pipeline
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-400" />Up to 15 automated AI screenings
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-400" />Proctored 12-min technical tests
              </li>
            </ul>
            <Link
              href="/signup"
              className="mt-6 inline-flex w-full justify-center rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
            >
              Launch Free Pilot
            </Link>
          </div>

          <div className="rounded-2xl border border-indigo-500/40 bg-indigo-950/20 p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">Veltrix Pro</h3>
              <span className="rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-xs font-medium text-indigo-300">
                Most Popular
              </span>
            </div>
            <p className="mt-2 text-3xl font-bold text-white">
              $49<span className="text-sm font-normal text-slate-400">/mo</span>{" "}
              <span className="text-sm font-medium text-indigo-300">
                · BDT 4,999/mo Local
              </span>
            </p>
            <ul className="mt-4 space-y-2 text-sm text-slate-300">
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-400" />Unlimited active job pipelines
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-400" />Unlimited AI CV &amp; technical screenings
              </li>
              <li className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-400" />Stripe global checkout or bKash/Bank onboarding
              </li>
            </ul>
            <Link
              href="/dashboard/billing"
              className="mt-6 inline-flex w-full justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              View Upgrade Plans
            </Link>
          </div>
        </div>
      </section>

      <SystemHealthCard />
    </div>
  );
}
