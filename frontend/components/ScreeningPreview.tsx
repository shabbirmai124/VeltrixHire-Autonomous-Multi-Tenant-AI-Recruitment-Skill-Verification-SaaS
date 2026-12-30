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
    <section aria-label="Sample candidate review" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_18px_48px_-22px_rgba(22,44,90,0.28)]">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950 px-5 py-4 text-sm font-semibold text-white">
        Backend engineering
        <span className="font-mono text-[11px] font-normal uppercase tracking-widest text-slate-300">Sample review</span>
      </div>
      <div className="p-4 sm:p-6">
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Choose an applicant">
          {samples.map((person, index) => (
            <button key={person.candidate_name} type="button" aria-pressed={index === selected}
              className="rounded-lg border border-slate-200 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 aria-pressed:border-blue-700 aria-pressed:bg-blue-50 aria-pressed:text-blue-800"
              onClick={() => setSelected(index)}>
              {person.candidate_name.split(" ")[0]}
            </button>
          ))}
        </div>
        <div aria-live="polite" aria-atomic="true">
          <div className="mt-6 flex items-center gap-4">
            <div className="relative grid size-20 shrink-0 place-items-center">
              <svg aria-hidden="true" viewBox="0 0 80 80" className="absolute inset-0 size-full -rotate-90 fill-none stroke-[6]">
                <circle cx="40" cy="40" r="36" className="stroke-slate-100" />
                <circle cx="40" cy="40" r="36" pathLength="100" strokeDasharray={candidate.final_score + ' 100'}
                  strokeLinecap="round" className="stroke-emerald-500" />
              </svg>
              <span className="font-mono text-xl font-semibold text-slate-950">
                <span className="sr-only">Overall score </span>{candidate.final_score.toFixed(1)}
              </span>
            </div>
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-slate-950">{candidate.candidate_name}</h2>
              <p className="mt-1 text-xs text-slate-600">40% résumé · 60% assessment</p>
            </div>
          </div>
          <dl className="my-5 space-y-3">
            {([["Résumé fit", candidate.match_score], ["Technical assessment", candidate.technical_score]] as const).map(([label, score]) => (
              <div key={label} className="grid grid-cols-[1fr_auto] gap-y-1 text-xs font-medium text-slate-700">
                <dt>{label}</dt>
                <dd className="font-mono">{score.toFixed(1)}</dd>
                <div aria-hidden="true" className="col-span-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-blue-600" style={{ width: score + "%" }} />
                </div>
              </div>
            ))}
          </dl>
          <div className="space-y-3 border-t border-slate-200 pt-4 text-sm leading-5 text-slate-700">
            <p className="flex gap-2"><CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald-700" />
              <span><strong>Evidence</strong> · {candidate.evidence}</span>
            </p>
            <p className="flex gap-2"><MessageSquareText aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-blue-700" />
              <span><strong>Explore in interview</strong> · {candidate.followUp}</span>
            </p>
          </div>
        </div>
      </div>
      <Link href="/demo" className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-4 text-sm font-semibold text-blue-700 hover:bg-blue-50">
        Review all sample applicants <ArrowUpRight aria-hidden="true" className="size-4" />
      </Link>
    </section>
  );
}
