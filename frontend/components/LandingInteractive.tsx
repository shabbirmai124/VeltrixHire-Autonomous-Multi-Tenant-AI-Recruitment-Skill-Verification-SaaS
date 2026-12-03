"use client";

import { useState } from "react";
import Link from "next/link";
import { Calendar, CheckCircle2, ShieldCheck } from "lucide-react";

interface SampleDossier {
  id: string;
  role: string;
  company: string;
  candidate: string;
  experience: string;
  skills: string;
  project: string;
  composite: string;
  resumeScore: string;
  technicalScore: string;
  integrity: string;
  duration: string;
  stage: string;
}

const SAMPLE_DOSSIERS: SampleDossier[] = [
  {
    id: "backend",
    role: "Senior Backend & AI Engineer",
    company: "Acme Cloud Systems",
    candidate: "Nadia Rahman",
    experience: "6 yrs",
    skills: "Python, PostgreSQL, Redis",
    project:
      "Built idempotent Stripe webhook workers processing 18k events/min with PostgreSQL row locks and exponential backoff retries.",
    composite: "88.4 / 100",
    resumeScore: "84.0",
    technicalScore: "91.3",
    integrity: "0 tab switches",
    duration: "09m 42s",
    stage: "Shortlisted",
  },
  {
    id: "frontend",
    role: "Principal Frontend Systems Engineer",
    company: "Acme Cloud Systems",
    candidate: "Tariq Chowdhury",
    experience: "7 yrs",
    skills: "TypeScript, Next.js, GraphQL",
    project:
      "Architected virtualized multi-tenant telemetry grids maintaining 60fps across 50k streaming rows with zero layout shift.",
    composite: "84.9 / 100",
    resumeScore: "81.5",
    technicalScore: "87.2",
    integrity: "0 tab switches",
    duration: "10m 18s",
    stage: "Shortlisted",
  },
  {
    id: "sre",
    role: "Site Reliability & Kubernetes Lead",
    company: "Acme Cloud Systems",
    candidate: "Elena Vance",
    experience: "8 yrs",
    skills: "Kubernetes, Terraform, Go",
    project:
      "Designed multi-region failover runbooks cutting p99 ingress recovery time from 14 minutes to 38 seconds under simulated packet loss.",
    composite: "82.6 / 100",
    resumeScore: "79.0",
    technicalScore: "85.0",
    integrity: "0 tab switches",
    duration: "11m 05s",
    stage: "Completed",
  },
];

export function HeroDossierPreview() {
  const [activeId, setActiveId] = useState<string>("backend");
  const current =
    SAMPLE_DOSSIERS.find((d) => d.id === activeId) ?? SAMPLE_DOSSIERS[0];

  return (
    <aside className="flex flex-col justify-between overflow-hidden rounded-lg border border-hairline bg-surface shadow-[0_2px_10px_rgba(10,37,64,0.06)]">
      <div>
        <div className="bg-navy px-6 py-4 text-ink-inverse">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-ink-inverse-muted">
              Sample Verified Dossier
            </p>
            <div className="flex items-center gap-1 rounded border border-white/15 bg-white/5 p-0.5">
              {SAMPLE_DOSSIERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveId(item.id)}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    item.id === current.id
                      ? "bg-white text-navy"
                      : "text-ink-inverse-muted hover:text-white"
                  }`}
                >
                  {item.id === "backend"
                    ? "Backend"
                    : item.id === "frontend"
                    ? "Frontend"
                    : "SRE"}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-3">
            <p className="font-display text-base font-semibold text-ink-inverse">
              {current.role}
            </p>
            <span className="text-xs font-medium text-emerald-300 whitespace-nowrap">
              {current.stage}
            </span>
          </div>
        </div>

        <div className="px-6 py-5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-medium text-ink">{current.candidate}</p>
            <p className="font-mono tabular-nums text-xs text-ink-muted">
              {current.experience} · {current.skills}
            </p>
          </div>
          <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
            {current.project}
          </p>
        </div>

        <dl className="divide-y divide-hairline border-t border-hairline px-6">
          <div className="flex items-center justify-between py-2.5 text-xs">
            <dt className="text-ink-muted">Composite Score</dt>
            <dd className="font-mono tabular-nums font-semibold text-ink">
              {current.composite}
            </dd>
          </div>
          <div className="flex items-center justify-between py-2.5 text-xs">
            <dt className="text-ink-muted">Resume Alignment (40%)</dt>
            <dd className="font-mono tabular-nums font-medium text-ink">
              {current.resumeScore}
            </dd>
          </div>
          <div className="flex items-center justify-between py-2.5 text-xs">
            <dt className="text-ink-muted">Technical Verification (60%)</dt>
            <dd className="font-mono tabular-nums font-medium text-ink">
              {current.technicalScore}
            </dd>
          </div>
          <div className="flex items-center justify-between py-2.5 text-xs">
            <dt className="text-ink-muted">Session Integrity</dt>
            <dd className="font-mono tabular-nums font-medium text-emerald-700">
              {current.integrity}
            </dd>
          </div>
        </dl>
      </div>

      <div className="flex items-center justify-between border-t border-hairline bg-surface-subtle/60 px-6 py-3.5 text-xs">
        <span className="font-mono tabular-nums text-ink-muted">
          Completed in {current.duration} · {current.company}
        </span>
        <Link
          href="/demo"
          className="font-medium text-brand hover:underline underline-offset-4 whitespace-nowrap"
        >
          Inspect workspace
        </Link>
      </div>
    </aside>
  );
}

export function ScoringSimulator() {
  const [semanticPct, setSemanticPct] = useState(82);
  const [rubricScore, setRubricScore] = useState(86);
  const [technicalScore, setTechnicalScore] = useState(90);
  const [gateThreshold, setGateThreshold] = useState(70);

  const hybridResumeMatch = Number(
    (0.35 * semanticPct + 0.65 * rubricScore).toFixed(1)
  );
  const clearedGate = hybridResumeMatch >= gateThreshold;
  const finalComposite = clearedGate
    ? Number((0.4 * hybridResumeMatch + 0.6 * technicalScore).toFixed(1))
    : Number((0.4 * hybridResumeMatch).toFixed(1));
  const autoInterview = clearedGate && finalComposite >= 80;

  return (
    <div className="grid divide-y divide-hairline overflow-hidden rounded-lg border border-hairline bg-surface lg:grid-cols-[1.1fr_0.9fr] lg:divide-x lg:divide-y-0">
      <div className="space-y-5 p-6 sm:p-8">
        <div>
          <p className="text-xs font-medium text-brand">
            Deterministic Calibration Engine
          </p>
          <h3 className="mt-1 font-display text-lg font-semibold text-ink">
            Simulate the 40 / 60 composite ranking model
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
            Adjust vector similarity, rubric alignment, live assessment output,
            and role threshold to preview gating and automatic interview
            scheduling.
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <div className="flex justify-between text-xs">
              <label htmlFor="sim-sem" className="font-medium text-ink">
                768d Cosine Similarity (35% of CV score)
              </label>
              <span className="font-mono tabular-nums text-ink-secondary">
                {semanticPct}%
              </span>
            </div>
            <input
              id="sim-sem"
              type="range"
              min={45}
              max={98}
              value={semanticPct}
              onChange={(e) => setSemanticPct(Number(e.target.value))}
              className="mt-1.5 w-full accent-brand"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <label htmlFor="sim-rubric" className="font-medium text-ink">
                Structured Resume Rubric (65% of CV score)
              </label>
              <span className="font-mono tabular-nums text-ink-secondary">
                {rubricScore} / 100
              </span>
            </div>
            <input
              id="sim-rubric"
              type="range"
              min={40}
              max={98}
              value={rubricScore}
              onChange={(e) => setRubricScore(Number(e.target.value))}
              className="mt-1.5 w-full accent-brand"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <label htmlFor="sim-tech" className="font-medium text-ink">
                Timed Technical Verification (60% of final)
              </label>
              <span className="font-mono tabular-nums text-ink-secondary">
                {technicalScore} / 100
              </span>
            </div>
            <input
              id="sim-tech"
              type="range"
              min={35}
              max={100}
              value={technicalScore}
              onChange={(e) => setTechnicalScore(Number(e.target.value))}
              className="mt-1.5 w-full accent-brand"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <label htmlFor="sim-gate" className="font-medium text-ink">
                Role Pass Gate Threshold
              </label>
              <span className="font-mono tabular-nums text-ink-secondary">
                {gateThreshold} pts
              </span>
            </div>
            <input
              id="sim-gate"
              type="range"
              min={50}
              max={90}
              step={5}
              value={gateThreshold}
              onChange={(e) => setGateThreshold(Number(e.target.value))}
              className="mt-1.5 w-full accent-brand"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-col justify-between bg-surface-subtle/50 p-6 sm:p-8">
        <div className="space-y-4">
          <p className="font-mono text-xs uppercase tracking-wider text-ink-muted">
            Computed Pipeline Decision
          </p>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-md border border-hairline bg-surface p-3.5">
              <p className="text-xs text-ink-muted">Hybrid CV Match</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-ink">
                {hybridResumeMatch}
              </p>
            </div>
            <div className="rounded-md border border-hairline bg-surface p-3.5">
              <p className="text-xs text-ink-muted">Final Composite</p>
              <p className="mt-1 font-mono tabular-nums text-2xl font-semibold text-brand">
                {finalComposite}
              </p>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-hairline pt-4 text-xs">
            <div className="flex items-center gap-2">
              <ShieldCheck
                className={`h-4 w-4 shrink-0 ${
                  clearedGate ? "text-emerald-700" : "text-amber-700"
                }`}
              />
              <span className="text-ink">
                {clearedGate
                  ? `Cleared ${gateThreshold}+ gate — timed assessment room unlocked automatically.`
                  : `Below ${gateThreshold} gate — logged under Applied without consuming interview capacity.`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {autoInterview ? (
                <Calendar className="h-4 w-4 shrink-0 text-emerald-700" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-ink-muted" />
              )}
              <span className="text-ink-secondary">
                {autoInterview
                  ? "Composite >= 80 — calendar auto-booking link dispatched to candidate."
                  : clearedGate
                  ? "Composite < 80 — ranked on leaderboard for hiring team review."
                  : "Composite locked at 40% CV weight until threshold is cleared."}
              </span>
            </div>
          </div>
        </div>

        <p className="mt-6 border-t border-hairline pt-4 font-mono text-[11px] text-ink-muted">
          Formula: final = 0.40 * (0.35 * sim + 0.65 * rubric) + 0.60 * tech
        </p>
      </div>
    </div>
  );
}
