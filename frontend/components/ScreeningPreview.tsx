"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, CheckCircle2, MessageSquareText } from "lucide-react";
import type { LeaderboardCandidate } from "@/lib/types";

type Sample = Pick<LeaderboardCandidate,
  "candidate_name" | "match_score" | "technical_score" | "final_score"
> & { evidence: string; followUp: string };

export function ScreeningPreview({ samples }: { samples: Sample[] }) {
  const [selected, setSelected] = useState(0);
  const candidate = samples[selected];
  if (!candidate) return null;

  return (
    <section aria-label="Sample candidate review" className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-navy px-5 py-4 text-sm font-semibold text-ink">
        Backend engineering
        <span className="font-mono text-[11px] font-normal uppercase tracking-widest text-ink-secondary">Sample review</span>
      </div>
      <div className="p-4 sm:p-6">
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Choose an applicant">
          {samples.map((person, index) => (
            <button key={person.candidate_name} type="button" aria-pressed={index === selected}
              className="rounded-lg border border-hairline py-2 text-sm font-medium text-ink-secondary hover:bg-surface-subtle aria-pressed:border-brand aria-pressed:bg-brand-tint aria-pressed:text-brand-hover"
              onClick={() => setSelected(index)}>
              {person.candidate_name.split(" ")[0]}
            </button>
          ))}
        </div>
        <div aria-live="polite" aria-atomic="true">
          <div className="chart-grid mt-5 flex items-center gap-4 rounded-xl border border-hairline p-3">
            <div className="relative grid size-20 shrink-0 place-items-center">
              <svg aria-hidden="true" viewBox="0 0 80 80" className="absolute inset-0 size-full -rotate-90 fill-none stroke-[6]">
                <circle cx="40" cy="40" r="36" className="stroke-hairline-strong" />
                <circle cx="40" cy="40" r="36" pathLength="100" strokeDasharray={candidate.final_score + ' 100'}
                  strokeLinecap="round" className="stroke-brand" />
              </svg>
              <span className="font-mono text-xl font-semibold text-ink">
                <span className="sr-only">Overall score </span>{candidate.final_score.toFixed(1)}
              </span>
            </div>
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-ink">{candidate.candidate_name}</h2>
              <p className="mt-1 text-xs text-ink-secondary">40% résumé · 60% assessment</p>
            </div>
          </div>
          <dl className="my-5 space-y-3">
            {([["Résumé fit", candidate.match_score], ["Technical assessment", candidate.technical_score]] as const).map(([label, score]) => (
              <div key={label} className="grid grid-cols-[1fr_auto] gap-y-1 text-xs font-medium text-ink-secondary">
                <dt>{label}</dt>
                <dd className="font-mono">{score.toFixed(1)}</dd>
                <div aria-hidden="true" className="col-span-2 h-1.5 overflow-hidden rounded-full bg-surface-subtle">
                  <div className="h-full rounded-full bg-brand" style={{ width: score + "%" }} />
                </div>
              </div>
            ))}
          </dl>
          <div className="space-y-3 border-t border-hairline pt-4 text-sm leading-5 text-ink-secondary">
            <p className="flex gap-2"><CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-positive" />
              <span><strong>Evidence</strong> · {candidate.evidence}</span>
            </p>
            <p className="flex gap-2"><MessageSquareText aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand" />
              <span><strong>Explore in interview</strong> · {candidate.followUp}</span>
            </p>
          </div>
        </div>
      </div>
      <Link href="/demo" className="flex items-center justify-between border-t border-hairline bg-canvas px-6 py-4 text-sm font-semibold text-brand hover:bg-brand-tint">
        Review all sample applicants <ArrowUpRight aria-hidden="true" className="size-4" />
      </Link>
    </section>
  );
}
