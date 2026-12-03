import Link from "next/link";
import { ArrowRight, Check, Lock, ShieldCheck } from "lucide-react";
import {
  HeroDossierPreview,
  ScoringSimulator,
} from "@/components/LandingInteractive";
import { APP_NAME } from "@/lib/config";

const workflowSteps = [
  {
    number: "01",
    title: "Structured Resume Extraction",
    description:
      "Applicants upload a standard PDF or DOCX file without creating an account. Text is extracted cleanly and mapped to a verified skills and project history schema.",
  },
  {
    number: "02",
    title: "Semantic and Rubric Alignment",
    description:
      "768-dimension vector embeddings measure semantic fit alongside a deterministic technical rubric so qualified engineers never get filtered out by brittle keyword rules.",
  },
  {
    number: "03",
    title: "Tailored Timed Verification",
    description:
      "Candidates clearing your configurable pass gate advance directly into a timed room featuring debugging and architecture scenarios grounded in their own resume claims.",
  },
  {
    number: "04",
    title: "Weighted Hiring Leaderboard",
    description:
      "Review a composite ranking weighted 40% on resume alignment and 60% on verified technical answers, complete with transcripts, bulk triage, and audit logs.",
  },
];

const securityControls = [
  {
    title: "Row-Level Tenant Isolation",
    detail:
      "Every workspace, job pipeline, and candidate record is scoped strictly to employer ownership with server-enforced access checks.",
  },
  {
    title: "Role-Based Access Control",
    detail:
      "Distinct Owner, Recruiter, and Reviewer permissions govern pipeline creation, stage transitions, and billing settings.",
  },
  {
    title: "Immutable Audit Ledger",
    detail:
      "Stage changes, bulk actions, reviewer notes, role edits, and team updates emit searchable, CSV-exportable audit records.",
  },
  {
    title: "Server-Synced Proctoring",
    detail:
      "Server-enforced countdown windows, focus-loss telemetry, and paste-burst tracking protect assessment integrity across refreshes.",
  },
  {
    title: "Formula-Safe Reporting",
    detail:
      "Candidate and audit CSV exports sanitize leading spreadsheet characters and validate external booking and portfolio URLs.",
  },
  {
    title: "Partitioned Session Security",
    detail:
      "Signed HttpOnly cookies, same-origin checks, and sliding-window rate limiting protect employer workflows in embedded environments.",
  },
];

export default function HomePage() {
  return (
    <div className="space-y-20 py-4">
      {/* Hero */}
      <section className="grid items-stretch gap-10 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="flex flex-col justify-center">
          <p className="text-sm font-medium text-brand">
            Enterprise Technical Screening &amp; Skill Verification
          </p>
          <h1 className="mt-3 font-display text-[clamp(2.25rem,4vw,3.35rem)] font-bold leading-[1.08] tracking-tight text-ink text-balance">
            Verify engineering skill before the first interview.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-secondary">
            {APP_NAME} parses PDF and DOCX resumes into structured dossiers,
            ranks applicants by 768-dimension semantic alignment, and administers
            a proctored technical check tailored to each engineer&apos;s
            production work.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href="/demo"
              className="inline-flex items-center gap-2 rounded-md bg-brand px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover whitespace-nowrap shrink-0"
            >
              Explore live demo
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/signup"
              className="inline-flex items-center rounded-md border border-hairline-strong bg-surface px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-subtle whitespace-nowrap shrink-0"
            >
              Start free pilot
            </Link>
            <Link
              href="/jobs"
              className="px-2 py-2.5 text-sm font-medium text-ink-secondary transition-colors hover:text-ink hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Browse open roles
            </Link>
          </div>
        </div>

        <HeroDossierPreview />
      </section>

      {/* Quantitative Context Strip */}
      <section className="grid divide-y divide-hairline rounded-lg border border-hairline bg-surface sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="p-6">
          <p className="font-mono tabular-nums text-2xl font-semibold text-ink">
            5–30 min
          </p>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Configurable verification window with 3 tailored architecture and
            debugging scenarios per role.
          </p>
        </div>
        <div className="p-6">
          <p className="font-mono tabular-nums text-2xl font-semibold text-ink">
            40% / 60%
          </p>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Composite leaderboard weighting across structured resume fit and
            live technical problem-solving.
          </p>
        </div>
        <div className="p-6">
          <p className="font-mono tabular-nums text-2xl font-semibold text-ink">
            Configurable Gate
          </p>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Set custom qualification thresholds (50–90 pts) per role with instant
            assessment unlock.
          </p>
        </div>
      </section>

      {/* Editorial Workflow Breakdown */}
      <section className="space-y-8">
        <div className="max-w-2xl">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            How the screening pipeline works
          </h2>
          <p className="mt-2 text-base text-ink-secondary">
            Every stage produces verifiable engineering evidence so hiring teams
            invest interview hours only in proven builders.
          </p>
        </div>

        <div className="grid gap-x-12 gap-y-8 border-t border-hairline pt-8 md:grid-cols-2">
          {workflowSteps.map((step) => (
            <div key={step.number} className="space-y-2">
              <div className="flex items-baseline gap-3">
                <span className="font-mono tabular-nums text-sm font-medium text-brand">
                  {step.number}.
                </span>
                <h3 className="font-display text-lg font-semibold text-ink">
                  {step.title}
                </h3>
              </div>
              <p className="pl-8 text-sm leading-relaxed text-ink-secondary">
                {step.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Scoring Simulator */}
      <section className="space-y-6 border-t border-hairline pt-14">
        <div className="max-w-2xl">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Transparent, auditable scoring math
          </h2>
          <p className="mt-2 text-base text-ink-secondary">
            No opaque black-box rejection. Tune how resume alignment, live
            technical performance, and role thresholds interact.
          </p>
        </div>
        <ScoringSimulator />
      </section>

      {/* Enterprise Governance & Security Architecture */}
      <section className="space-y-8 border-t border-hairline pt-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-brand">
              <Lock className="h-3.5 w-3.5" />
              Security &amp; Compliance Architecture
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              Built for multi-tenant engineering organizations
            </h2>
          </div>
          <Link
            href="/demo"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline underline-offset-4"
          >
            <ShieldCheck className="h-4 w-4" />
            Inspect sample audit &amp; proctoring data
          </Link>
        </div>

        <div className="grid divide-y divide-hairline overflow-hidden rounded-lg border border-hairline bg-surface md:grid-cols-3 md:divide-x md:divide-y-0">
          {securityControls.slice(0, 3).map((ctrl) => (
            <div key={ctrl.title} className="space-y-2 p-6">
              <h3 className="font-display text-sm font-semibold text-ink">
                {ctrl.title}
              </h3>
              <p className="text-xs leading-relaxed text-ink-secondary">
                {ctrl.detail}
              </p>
            </div>
          ))}
        </div>
        <div className="grid divide-y divide-hairline overflow-hidden rounded-lg border border-hairline bg-surface md:grid-cols-3 md:divide-x md:divide-y-0">
          {securityControls.slice(3, 6).map((ctrl) => (
            <div key={ctrl.title} className="space-y-2 p-6">
              <h3 className="font-display text-sm font-semibold text-ink">
                {ctrl.title}
              </h3>
              <p className="text-xs leading-relaxed text-ink-secondary">
                {ctrl.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing Comparison */}
      <section className="space-y-8 border-t border-hairline pt-14">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              Simple plans from startup pilot to global orgs
            </h2>
            <p className="mt-2 text-base text-ink-secondary">
              Global USD checkout via Stripe or local BDT onboarding for teams
              in Bangladesh.
            </p>
          </div>
          <Link
            href="/demo"
            className="text-sm font-medium text-brand hover:underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            Try the interactive demo first
          </Link>
        </div>

        <div className="grid overflow-hidden divide-y divide-hairline rounded-lg border border-hairline bg-surface lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          <div className="flex flex-col justify-between p-8">
            <div>
              <p className="text-sm font-medium text-ink-muted">
                For early-stage teams
              </p>
              <h3 className="mt-1 font-display text-xl font-semibold text-ink">
                Free Pilot
              </h3>
              <p className="mt-4 font-mono tabular-nums text-3xl font-semibold text-ink">
                $0{" "}
                <span className="font-sans text-sm font-normal text-ink-muted">
                  for 14 days
                </span>
              </p>
              <ul className="mt-6 space-y-3 border-t border-hairline pt-6 text-sm text-ink-secondary">
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-ink-muted" />1 active
                  job pipeline
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-ink-muted" />
                  15 automated resume screenings
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-ink-muted" />
                  Proctored technical verification room
                </li>
              </ul>
            </div>

            <Link
              href="/signup"
              className="mt-8 inline-flex w-full justify-center rounded-md border border-hairline-strong bg-surface px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-subtle"
            >
              Start free pilot
            </Link>
          </div>

          <div className="flex flex-col justify-between bg-navy p-8 text-ink-inverse">
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <p className="text-sm font-medium text-sky-300">
                  For scaling engineering orgs
                </p>
                <span className="text-xs font-medium text-ink-inverse-muted">
                  Recommended
                </span>
              </div>
              <h3 className="mt-1 font-display text-xl font-semibold text-ink-inverse">
                Veltrix Pro
              </h3>
              <p className="mt-4 font-mono tabular-nums text-3xl font-semibold text-ink-inverse">
                $49{" "}
                <span className="font-sans text-sm font-normal text-ink-inverse-muted">
                  / month · or BDT 4,999 local
                </span>
              </p>
              <ul className="mt-6 space-y-3 border-t border-white/15 pt-6 text-sm text-ink-inverse-muted">
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-sky-300" />
                  Unlimited active job pipelines
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-sky-300" />
                  Cross-role Talent Pool, bulk triage &amp; compare
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-sky-300" />
                  RBAC seats, audit logs &amp; Stripe / bKash / Nagad
                </li>
              </ul>
            </div>

            <Link
              href="/dashboard/billing"
              className="mt-8 inline-flex w-full justify-center rounded-md bg-surface px-4 py-2.5 text-sm font-medium text-navy transition-colors hover:bg-surface-subtle"
            >
              View Pro plans
            </Link>
          </div>

          <div className="flex flex-col justify-between p-8">
            <div>
              <p className="text-sm font-medium text-brand">
                For multi-team recruiting
              </p>
              <h3 className="mt-1 font-display text-xl font-semibold text-ink">
                Enterprise
              </h3>
              <p className="mt-4 font-mono tabular-nums text-3xl font-semibold text-ink">
                Custom{" "}
                <span className="font-sans text-sm font-normal text-ink-muted">
                  annual agreement
                </span>
              </p>
              <ul className="mt-6 space-y-3 border-t border-hairline pt-6 text-sm text-ink-secondary">
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-brand" />
                  Dedicated E2B sandbox &amp; Langfuse telemetry
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-brand" />
                  Custom retention policies &amp; compliance exports
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-brand" />
                  Priority engineering onboarding &amp; SLA
                </li>
              </ul>
            </div>

            <Link
              href="/dashboard/billing"
              className="mt-8 inline-flex w-full justify-center rounded-md border border-hairline-strong bg-surface px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-subtle"
            >
              Request enterprise onboarding
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
