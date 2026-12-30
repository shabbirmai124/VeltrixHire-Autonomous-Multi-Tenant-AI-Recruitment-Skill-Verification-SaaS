import Link from "next/link";
import { ArrowRight, Check, FileText, Code2, Users } from "lucide-react";
import { APP_NAME, SALES_EMAIL, salesLink } from "@/lib/config";
import { buildDemoWorkspace, DEMO_JOB_BACKEND_ID } from "@/lib/server/demo-data";
import { ScreeningPreview } from "@/components/ScreeningPreview";

const workflow = [
  { Icon: FileText, title: "Publish a role", copy: "Choose the skills that matter and share one application link. Candidates can apply with a PDF or DOCX without creating an account." },
  { Icon: Code2, title: "Test a résumé claim", copy: "Set the invitation threshold and choose a 5–30 minute assessment. Ask how an applicant would debug a scenario drawn from their experience." },
  { Icon: Users, title: "Plan the interview", copy: "Compare answers, see how scores were calculated and mark topics to revisit. Your team decides who moves forward." },
];

const plans = [
  { name: "Free Pilot", price: "$0", period: "No card required",
    features: ["1 active role", "15 résumé screenings", "Timed skills assessments"],
    href: "/signup", action: "Start free pilot" },
  { name: "Veltrix Pro", price: "$49", period: "per month · BDT 4,999 locally",
    features: ["Unlimited active roles", "Unlimited screenings", "Payment verified before activation"],
    href: "/dashboard/billing", action: "View billing options" },
];

const primary = "inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800";
const secondary = "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50";
const heading = "font-display text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl";

export default function HomePage() {
  // Keep the marketing sample deterministic during static prerendering.
  const board = buildDemoWorkspace(Date.UTC(2026, 0, 1)).leaderboards[DEMO_JOB_BACKEND_ID];
  const samples = board.candidates.filter((candidate) => candidate.assessment_status === "graded")
    .slice(0, 3).map((candidate) => ({
      candidate_name: candidate.candidate_name,
      match_score: candidate.match_score,
      technical_score: candidate.technical_score,
      final_score: candidate.final_score,
      evidence: candidate.question_evaluations[0]?.critique || candidate.matched_strengths[0],
      followUp: candidate.missing_gaps[0],
    }));

  return (
    <div className="space-y-16 pb-8 sm:space-y-24">
      <section className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:pt-6">
        <div>
          <p className="flex items-center gap-3 text-sm font-semibold text-blue-700">
            <span className="h-0.5 w-8 bg-blue-600" />Technical hiring for engineering teams
          </p>
          <h1 className="mt-5 max-w-xl font-display text-[clamp(2.5rem,5vw,4.25rem)] font-bold leading-[1.06] tracking-[-0.05em] text-balance text-slate-950">
            See the skills behind <span className="text-blue-700">the résumé.</span>
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-8 text-slate-600">
            {APP_NAME} turns project experience into short technical assessments.
            Review answers alongside résumé scores and walk into each interview with better questions.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link className={primary} href="/demo">Explore live demo <ArrowRight className="size-4" /></Link>
            <Link className={secondary} href="/signup">Start free pilot</Link>
          </div>
          <p className="mt-4 text-sm text-slate-600">No sign-in for the demo. All applicants are fictional.</p>
        </div>
        <ScreeningPreview samples={samples} />
      </section>

      <section id="workflow" className="scroll-mt-8 border-t border-slate-200 pt-12">
        <h2 className={heading}>From job post to shortlist</h2>
        <div className="mt-9 grid gap-8 md:grid-cols-3">
          {workflow.map(({ Icon, title, copy }) => (
            <div key={title}>
              <Icon aria-hidden="true" className="mb-4 size-6 text-blue-700" />
              <h3 className="font-display text-lg font-bold text-slate-950">{title}</h3>
              <p className="mt-2 leading-7 text-slate-600">{copy}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="pricing" className="scroll-mt-8">
        <h2 className={heading}>Choose a plan for your hiring volume</h2>
        <div className="mt-8 grid gap-5 md:grid-cols-2">
          {plans.map((plan) => (
            <article key={plan.name} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
              <h3 className="font-display text-xl font-bold">{plan.name}</h3>
              <p className="mt-3 flex flex-wrap items-baseline gap-3">
                <span className="font-display text-4xl font-bold tracking-tight">{plan.price}</span>
                <span className="text-sm text-slate-600">{plan.period}</span>
              </p>
              <ul className="my-6 flex-1 space-y-3 border-t border-slate-200 pt-5 text-sm text-slate-700">
                {plan.features.map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <Check aria-hidden="true" className="size-4 shrink-0 text-emerald-700" />{item}
                  </li>
                ))}
              </ul>
              <Link className={plan.href === "/signup" ? secondary : primary} href={plan.href}>{plan.action}</Link>
            </article>
          ))}
        </div>
        <p className="mt-5 text-sm text-slate-600">
          Prefer a walkthrough?{" "}
          <a className="font-semibold text-blue-700 underline underline-offset-4"
            href={salesLink("Schedule a demo", "We are hiring for…\nExpected applicants per month…\nOur time zone and availability…")}>
            {SALES_EMAIL ? "Arrange a team demo" : "View publisher profile on GitHub"}
          </a>
        </p>
      </section>

      <section id="licensing" className="grid scroll-mt-8 items-center gap-6 rounded-2xl bg-slate-950 p-7 text-white sm:p-10 md:grid-cols-[1fr_auto]">
        <div className="max-w-xl">
          <h2 className="font-display text-2xl font-bold tracking-tight">Want to host {APP_NAME} yourself?</h2>
          <p className="mt-3 leading-7 text-slate-300">
            Ask about a separate commercial source license. Tell us how you plan to deploy the software and what support you need.
          </p>
        </div>
        <div className="flex flex-col items-start gap-2">
          <a className={secondary} href={salesLink("Commercial license inquiry",
            "Company…\nIntended use and hosting…\nExpected hiring volume…\nSupport requirements…")}>
            {SALES_EMAIL ? "Discuss licensing" : "View publisher on GitHub"} <ArrowRight className="size-4" />
          </a>
          {SALES_EMAIL && <span className="break-all text-xs text-slate-300">{SALES_EMAIL}</span>}
        </div>
      </section>
    </div>
  );
}
