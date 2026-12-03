import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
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
    title: "Tailored 12-Minute Verification",
    description:
      "Candidates scoring 70 or higher advance directly into a timed assessment featuring three debugging and architecture scenarios built from their own resume claims.",
  },
  {
    number: "04",
    title: "Weighted Hiring Leaderboard",
    description:
      "Recruiters review a composite ranking weighted 40% on resume alignment and 60% on verified technical answers, with full transcripts and integrity logs.",
  },
];

const sampleCandidateMetrics = [
  { label: "Composite Score", value: "88.4 / 100" },
  { label: "Resume Alignment (40%)", value: "84.0" },
  { label: "Technical Check (60%)", value: "91.3" },
  { label: "Session Integrity", value: "0 tab switches" },
];

export default function HomePage() {
  return (
    <div className="space-y-20 py-4">
      {/* Hero */}
      <section className="grid items-stretch gap-10 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="flex flex-col justify-center">
          <p className="text-sm font-medium text-blue-700">
            Technical Hiring &amp; Skill Verification
          </p>
          <h1 className="mt-3 font-display text-[clamp(2.25rem,4vw,3.35rem)] font-bold leading-[1.08] tracking-tight text-slate-950 text-balance">
            Verify engineering skill before the first interview.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
            {APP_NAME} parses PDF and DOCX resumes into structured profiles, ranks
            candidates by semantic alignment, and administers a 12-minute technical
            assessment tailored to each applicant&apos;s production work.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href="/demo"
              className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              Explore live demo
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/signup"
              className="inline-flex items-center rounded-md border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Start free pilot
            </Link>
            <Link
              href="/jobs"
              className="px-2 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-950 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Browse open roles
            </Link>
          </div>
        </div>

        {/* Grounded Evaluation Preview Panel */}
        <aside className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-6">
          <div>
            <div className="flex items-baseline justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Sample Candidate Dossier
                </p>
                <p className="mt-1 font-display text-base font-semibold text-slate-950">
                  Senior Backend &amp; AI Engineer
                </p>
              </div>
              <span className="text-xs font-medium text-emerald-700 whitespace-nowrap">
                Shortlisted
              </span>
            </div>

            <div className="py-5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-medium text-slate-950">Nadia Rahman</p>
                <p className="font-mono tabular-nums text-xs text-slate-500">
                  6 yrs · Python, PostgreSQL, Redis
                </p>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                Built idempotent Stripe webhook workers processing 18k events/min
                with PostgreSQL row locks and exponential backoff retries.
              </p>
            </div>

            <dl className="divide-y divide-slate-200 border-t border-slate-200">
              {sampleCandidateMetrics.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between py-2.5 text-xs"
                >
                  <dt className="text-slate-500">{item.label}</dt>
                  <dd className="font-mono tabular-nums font-medium text-slate-900">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-4 text-xs">
            <span className="text-slate-500">
              Completed in 09m 42s · Acme Cloud Systems
            </span>
            <Link
              href="/demo"
              className="font-medium text-blue-700 hover:underline underline-offset-4 whitespace-nowrap"
            >
              Inspect workspace
            </Link>
          </div>
        </aside>
      </section>

      {/* Quantitative Context Strip */}
      <section className="grid divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="p-6">
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-950">
            12 min
          </p>
          <p className="mt-1.5 text-sm text-slate-600">
            Timed verification room with 3 tailored architecture and debugging scenarios.
          </p>
        </div>
        <div className="p-6">
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-950">
            40% / 60%
          </p>
          <p className="mt-1.5 text-sm text-slate-600">
            Composite leaderboard weighting across structured resume fit and live coding checks.
          </p>
        </div>
        <div className="p-6">
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-950">
            70+ gate
          </p>
          <p className="mt-1.5 text-sm text-slate-600">
            Automatic assessment unlock for qualified candidates with zero recruiter bottleneck.
          </p>
        </div>
      </section>

      {/* Editorial Workflow Breakdown */}
      <section className="space-y-8">
        <div className="max-w-2xl">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
            How the screening pipeline works
          </h2>
          <p className="mt-2 text-base text-slate-600">
            Every step produces verifiable evidence so hiring managers spend
            interview hours only with qualified engineers.
          </p>
        </div>

        <div className="grid gap-x-12 gap-y-8 border-t border-slate-200 pt-8 md:grid-cols-2">
          {workflowSteps.map((step) => (
            <div key={step.number} className="space-y-2">
              <div className="flex items-baseline gap-3">
                <span className="font-mono tabular-nums text-sm font-medium text-blue-700">
                  {step.number}.
                </span>
                <h3 className="font-display text-lg font-semibold text-slate-950">
                  {step.title}
                </h3>
              </div>
              <p className="pl-8 text-sm leading-relaxed text-slate-600">
                {step.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing Comparison */}
      <section className="space-y-8 border-t border-slate-200 pt-14">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
              Simple plans for engineering teams
            </h2>
            <p className="mt-2 text-base text-slate-600">
              Global USD checkout via Stripe or local BDT onboarding for teams in Bangladesh.
            </p>
          </div>
          <Link
            href="/demo"
            className="text-sm font-medium text-blue-700 hover:underline underline-offset-4 whitespace-nowrap shrink-0"
          >
            Try the interactive demo first
          </Link>
        </div>

        <div className="grid divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white md:grid-cols-2 md:divide-x md:divide-y-0">
          <div className="flex flex-col justify-between p-8">
            <div>
              <p className="text-sm font-medium text-slate-500">
                For early-stage teams
              </p>
              <h3 className="mt-1 font-display text-xl font-semibold text-slate-950">
                Free Pilot
              </h3>
              <p className="mt-4 font-mono tabular-nums text-3xl font-semibold text-slate-950">
                $0{" "}
                <span className="font-sans text-sm font-normal text-slate-500">
                  for 14 days
                </span>
              </p>
              <ul className="mt-6 space-y-3 border-t border-slate-200 pt-6 text-sm text-slate-700">
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-slate-500" />1 active
                  job pipeline
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-slate-500" />
                  15 automated resume screenings
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-slate-500" />
                  Timed 12-minute technical assessments
                </li>
              </ul>
            </div>

            <Link
              href="/signup"
              className="mt-8 inline-flex w-full justify-center rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50"
            >
              Start free pilot
            </Link>
          </div>

          <div className="flex flex-col justify-between bg-slate-50/50 p-8">
            <div>
              <div className="flex items-baseline justify-between gap-4">
                <p className="text-sm font-medium text-blue-700">
                  For scaling engineering orgs
                </p>
                <span className="text-xs font-medium text-slate-500">
                  Recommended
                </span>
              </div>
              <h3 className="mt-1 font-display text-xl font-semibold text-slate-950">
                Veltrix Pro
              </h3>
              <p className="mt-4 font-mono tabular-nums text-3xl font-semibold text-slate-950">
                $49{" "}
                <span className="font-sans text-sm font-normal text-slate-500">
                  / month · or BDT 4,999 / month local
                </span>
              </p>
              <ul className="mt-6 space-y-3 border-t border-slate-200 pt-6 text-sm text-slate-700">
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-blue-700" />
                  Unlimited active job pipelines
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-blue-700" />
                  Unlimited resume parsing &amp; technical screenings
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-blue-700" />
                  Stripe global billing or bKash, Nagad, and BEFTN activation
                </li>
              </ul>
            </div>

            <Link
              href="/dashboard/billing"
              className="mt-8 inline-flex w-full justify-center rounded-md bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800"
            >
              View Pro plans
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
