import Link from "next/link";
import {
  ArrowRight, BriefcaseBusiness, Check, CirclePlay, CodeXml, FileSearch,
  ListChecks, LockKeyhole, ScrollText, ShieldCheck, Sparkles, Users,
} from "lucide-react";
import { HeroDossierPreview, ScoringSimulator } from "@/components/LandingInteractive";
import { buildDemoWorkspace } from "@/lib/server/demo-data";

const steps = [
  { icon: BriefcaseBusiness, title: "Publish a role", text: "Set the skills, resume threshold and test duration. Share one application link." },
  { icon: FileSearch, title: "Screen resumes", text: "See how each applicant’s experience matches the role, including strengths and gaps." },
  { icon: CodeXml, title: "Verify skills", text: "Invite qualified applicants to solve three timed scenarios based on their own projects." },
  { icon: ListChecks, title: "Build your shortlist", text: "Compare answers and scores side by side, then choose who to interview." },
];

const security = [
  { icon: LockKeyhole, title: "Private resumes", text: "Downloads from private storage use links that expire after 60 seconds." },
  { icon: Users, title: "Team permissions", text: "Assign owner, recruiter and reviewer roles to control workspace access." },
  { icon: ScrollText, title: "Audit history", text: "Review who changed a candidate’s stage or updated the team’s permissions." },
];

const plans = [
  { name: "Free Pilot", price: "$0", term: "for 14 days", features: ["One active role", "15 resume screenings", "Timed technical assessments"], label: "Start free pilot", href: "/signup" },
  { name: "Veltrix Pro", price: "$49", term: "per month", features: ["Unlimited active roles", "Unlimited screenings and assessments", "Local billing at BDT 4,999 per month"], label: "View billing options", href: "/dashboard/billing" },
];

async function SampleScorecards() {
  "use cache";
  const demo = buildDemoWorkspace();
  const profiles = demo.jobs.map((job, index) => ({
    role: job.title,
    candidate: demo.leaderboards[job.id].candidates[0],
    portrait: `/demo/engineer-${index + 1}.jpg`,
  }));
  return <HeroDossierPreview profiles={profiles} />;
}

const sectionTitle = "font-display text-[clamp(1.8rem,3vw,2.45rem)] leading-tight font-bold tracking-[-.045em] text-slate-950";
const eyebrow = "text-xs font-bold uppercase tracking-[.15em] text-brand";

export default function HomePage() {
  return (
    <div className="bg-white">
      <section className="hero border-b border-slate-200">
        <div className="site-width grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1fr_1.03fr] lg:gap-12 lg:py-[clamp(68px,6vw,96px)]">
          <div className="text-center lg:text-left">
            <p className="inline-flex items-center gap-2 text-xs font-bold tracking-[.12em] text-brand uppercase">
              <Sparkles size={17} strokeWidth={2.2} /> AI-powered technical hiring
            </p>
            <h1 className="mt-5 font-display text-[clamp(2.1rem,10vw,3.75rem)] leading-[1.095] font-bold tracking-[-.042em] text-[#09152e] lg:text-[clamp(2.75rem,4.55vw,3.95rem)]">
              Verify real<br />engineering skills<br />before you hire<span className="text-blue-600">.</span>
            </h1>
            <p className="mx-auto mt-5 max-w-[490px] text-[17px] leading-[1.6] text-slate-600 sm:text-lg lg:mx-0">
              Screen resumes, run tailored coding assessments, and compare how candidates solve real engineering problems.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3 text-[15px] lg:justify-start">
              <Link href="/signup" className="primary-action min-h-12 gap-2.5 px-5 max-[400px]:px-2 max-[400px]:text-sm">
                Start free pilot <ArrowRight size={17} />
              </Link>
              <Link href="/demo" className="secondary-action min-h-12 gap-2 px-5 max-[400px]:px-2 max-[400px]:text-sm">
                <CirclePlay size={18} /> Live demo
              </Link>
            </div>
            <p className="mt-4 flex items-center justify-center gap-2 text-[13px] max-[360px]:text-[11px] text-slate-600 lg:justify-start">
              <ShieldCheck size={16} /> 15 free screenings <span aria-hidden="true">·</span> No credit card required
            </p>
          </div>
          <SampleScorecards />
        </div>
      </section>

      <section id="how-it-works" className="site-width py-14 text-center sm:py-[68px]">
        <p className={eyebrow}>How it works</p>
        <h2 className={`mt-3 ${sectionTitle}`}>From resume to shortlist</h2>
        <ol className="mt-10 grid gap-y-9 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(({ icon: Icon, title, text }, index) => (
            <li key={title} className="relative px-4">
              <span className="mx-auto grid size-14 place-items-center rounded-2xl border border-blue-100 bg-blue-50 text-brand">
                <Icon size={26} strokeWidth={1.8} />
              </span>
              {index !== steps.length - 1 && (
                <div aria-hidden="true" className="absolute top-7 left-[calc(50%+3rem)] hidden w-[calc(100%-6rem)] items-center text-blue-300 lg:flex">
                  <div className="flex-1 border-t border-dashed border-blue-200" />
                  <ArrowRight size={16} className="absolute -right-1.5" />
                </div>
              )}
              <h3 className="mt-5 font-display text-lg font-bold tracking-tight">{title}</h3>
              <p className="mx-auto mt-2 max-w-[255px] text-[15px] leading-relaxed text-slate-600">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-y border-slate-200 bg-slate-50 py-14 sm:py-18">
        <div className="site-width max-w-5xl">
          <div className="mb-8 text-center">
            <p className={eyebrow}>Scoring simulator</p>
            <h2 className={`mt-3 ${sectionTitle}`}>What goes into a score?</h2>
            <p className="mx-auto mt-3 max-w-xl text-slate-600">
              Adjust the sample scores to see who qualifies for a test and how results affect the final ranking. Your team makes the hiring decision.
            </p>
          </div>
          <ScoringSimulator />
        </div>
      </section>

      <section id="pricing" className="site-width max-w-4xl py-14 sm:py-18">
        <div className="text-center">
          <p className={eyebrow}>Pricing</p>
          <h2 className={`mt-3 ${sectionTitle}`}>Plans for engineering teams</h2>
        </div>
        <div className="mt-9 grid gap-5 md:grid-cols-2">
          {plans.map(({ name, price, term, features, label, href }, index) => (
            <article key={name} className={`flex flex-col rounded-2xl border p-7 sm:p-9 ${index ? "border-blue-200 bg-blue-50/40" : "border-slate-200"}`}>
              <h3 className="font-display text-xl font-bold tracking-tight">{name}</h3>
              <p className="mt-4 text-sm text-slate-600">
                <span className="mr-1 text-4xl font-bold tracking-tight text-slate-950">{price}</span> {term}
              </p>
              <ul className="mt-6 grow space-y-3 border-t border-slate-200 py-6 text-[15px] text-slate-700">
                {features.map((feature) => <li key={feature} className="flex items-start gap-2.5"><Check size={17} className="mt-0.5 shrink-0 text-brand" /> {feature}</li>)}
              </ul>
              <Link href={href} className={`py-3 text-sm ${index ? "primary-action" : "secondary-action"}`}>{label}</Link>
            </article>
          ))}
        </div>
      </section>

      <section aria-label="Workspace security" className="border-t border-slate-200 bg-slate-50">
        <div className="site-width grid gap-8 py-12 sm:grid-cols-3">
          {security.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex gap-3">
              <Icon size={21} className="mt-0.5 shrink-0 text-brand" />
              <div>
                <h3 className="font-bold">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
