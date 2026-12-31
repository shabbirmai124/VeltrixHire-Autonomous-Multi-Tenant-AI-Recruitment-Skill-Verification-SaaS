"use client";

import { useState } from "react";
import Image from "next/image";
import {
  ArrowRight, ChevronLeft, ChevronRight, Clock3, FileChartColumn,
  RotateCcw, ShieldCheck, Timer,
} from "lucide-react";
import { CandidateDrawer } from "@/components/CandidateDrawer";
import { computeFinalScore, computeHybridMatchScore } from "@/lib/server/vector";
import type { LeaderboardCandidate } from "@/lib/types";

const skillIcons: Record<string, string> = {
  Python: "python", FastAPI: "fastapi", PostgreSQL: "postgresql",
  TypeScript: "typescript", "Next.js": "nextjs", React: "react",
  Go: "go", Kubernetes: "kubernetes", Terraform: "terraform",
};

function ScoreRing({ score }: { score: number }) {
  return (
    <div className="relative grid size-[96px] shrink-0 place-items-center sm:size-[122px]">
      <svg viewBox="0 0 112 112" className="absolute inset-0 -rotate-90" fill="none" strokeWidth="8" aria-hidden="true">
        <circle cx="56" cy="56" r="50" stroke="#e3ecfa" />
        <circle cx="56" cy="56" r="50" pathLength="100" stroke="#2463eb" strokeLinecap="round" strokeDasharray={`${score} 100`} />
      </svg>
      <div className="text-center">
        <p className="font-display text-[25px] leading-tight font-bold tracking-[-.04em] text-slate-950 sm:text-[31px]">
          {score.toFixed(1)}
        </p>
        <p className="mt-0.5 text-[10px] font-medium text-slate-500 sm:text-xs">Final score</p>
      </div>
    </div>
  );
}

function ScoreBar({ label, score, weight }: { label: string; score: number; weight: number }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-1 text-xs font-medium text-slate-700 sm:text-sm">
        <span>{label} <span className="hidden text-xs text-slate-500 sm:inline">({weight}%)</span></span>
        <span className="font-bold tabular-nums text-slate-950 sm:text-[15px]">{score.toFixed(1)}</span>
      </div>
      <div className="h-[7px] overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-[#306bea] transition-[width]" style={{ width: score + "%" }} />
      </div>
    </div>
  );
}

type Profile = { candidate: LeaderboardCandidate; role: string; portrait: string };

export function HeroDossierPreview({ profiles }: { profiles: Profile[] }) {
  const [index, setIndex] = useState(0);
  const [showReport, setShowReport] = useState(false);
  const { role, candidate, portrait } = profiles[index];
  const seconds = candidate.time_taken_seconds;
  const clean = candidate.tab_switches === 0 && !candidate.paste_burst_count && !candidate.overtime_flagged;

  return (
    <>
      <section aria-label="Sample candidate scorecards" className="w-full max-w-[554px] justify-self-center overflow-hidden rounded-[18px] border border-[#d7e1ef] bg-white text-left shadow-[0_22px_52px_-18px_rgba(21,54,115,.22),0_4px_12px_-4px_rgba(21,54,115,.08)] lg:justify-self-end">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3.5 sm:px-7 sm:py-[18px]">
          <h2 className="flex items-center gap-2 text-sm font-bold tracking-tight sm:gap-2.5 sm:text-[17px]">
            <FileChartColumn className="size-5 text-blue-600" /> Candidate scorecard
          </h2>
          <div className="flex items-center gap-1.5">
            <span className="mr-1.5 hidden text-xs font-medium tabular-nums text-slate-500 min-[380px]:block">
              {index + 1} / {profiles.length}
            </span>
            {[-1, 1].map((delta) => (
              <button
                type="button"
                key={delta}
                aria-label={delta === 1 ? "Next candidate" : "Previous candidate"}
                className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-brand"
                onClick={() => setIndex((index + delta + profiles.length) % profiles.length)}
              >
                {delta === 1 ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
              </button>
            ))}
          </div>
        </div>

        <div aria-live="polite" aria-atomic="true" className="px-4 py-5 sm:px-7 sm:py-6">
          <div className="flex items-center gap-3 sm:gap-4">
            <Image src={portrait} width={58} height={58} alt="" unoptimized className="size-12 rounded-full object-cover sm:size-[58px]" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-1">
                <h3 className="text-base font-bold tracking-tight text-slate-950 sm:text-xl">{candidate.candidate_name}</h3>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800 sm:px-3 sm:text-xs">
                  <span className="size-1.5 rounded-full bg-emerald-500" />{candidate.stage}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600 sm:text-sm">{role}</p>
            </div>
          </div>

          <div className="my-5 flex items-center gap-4 border-y border-slate-200 py-5 sm:my-6 sm:gap-9 sm:py-6">
            <ScoreRing score={candidate.final_score} />
            <div className="flex-1 space-y-4 sm:space-y-5">
              <ScoreBar label="Resume match" score={candidate.match_score} weight={40} />
              <ScoreBar label="Technical test" score={candidate.technical_score} weight={60} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span className="mr-1 hidden text-sm font-medium text-slate-600 sm:inline lg:max-[1160px]:hidden">Top skills</span>
            {candidate.extracted_skills.slice(0, 3).map((skill) => (
              <span key={skill} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-700 sm:px-2.5 sm:text-[13px]">
                {skillIcons[skill] && <Image src={`/demo/skills/${skillIcons[skill]}.svg`} width={16} height={16} alt="" unoptimized />}
                {skill}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/80 px-4 py-4 text-xs font-medium sm:px-7 sm:py-[18px] sm:text-[13px]">
          <div className="flex items-center gap-4 text-slate-600">
            {clean && <span className="flex items-center gap-1.5"><ShieldCheck size={17} className="text-emerald-600" /> Clean session</span>}
            {seconds !== null && (
              <span className="hidden items-center gap-1.5 sm:flex">
                <Clock3 size={15} /> {Math.floor(seconds / 60)}m {String(seconds % 60).padStart(2, "0")}s
              </span>
            )}
          </div>
          <button type="button" onClick={() => setShowReport(true)} className="flex items-center gap-1.5 font-semibold text-brand hover:text-brand-hover hover:underline">
            View report <ArrowRight size={15} />
          </button>
        </div>
      </section>
      {showReport && <CandidateDrawer candidate={candidate} jobTitle={role} readOnly onClose={() => setShowReport(false)} />}
    </>
  );
}

const initialScores = { rubric: 86, similarity: 82, technical: 90, threshold: 70 };

export function ScoringSimulator() {
  const [scores, setScores] = useState(initialScores);
  const { rubric, similarity, technical, threshold } = scores;
  const { hybridMatchScore: match } = computeHybridMatchScore(rubric, similarity / 100);
  const qualified = match >= threshold;
  const final = computeFinalScore(match, qualified ? technical : 0);

  return (
    <div className="grid gap-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs md:grid-cols-2 md:gap-12 md:p-9">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-lg font-bold">Try the scoring model</h3>
          <button type="button" onClick={() => setScores(initialScores)} className="flex items-center gap-1 text-sm font-medium text-brand hover:underline">
            <RotateCcw size={14} /> Reset
          </button>
        </div>
        {([
          ["rubric", "Resume rubric", "75% of match"],
          ["similarity", "Semantic similarity", "25% of match"],
          ["threshold", "Pass threshold", "50–90"],
          ["technical", "Technical test", "60% of final"],
        ] as const).map(([key, title, detail]) => (
          <div key={key} className={key === "technical" && !qualified ? "opacity-50" : ""}>
            <label htmlFor={key} className="flex items-baseline justify-between gap-2 text-sm font-medium">
              <span>{title} <span className="ml-1 text-xs text-slate-500">{detail}</span></span>
              <span className="font-mono text-brand">{scores[key]}</span>
            </label>
            <input
              type="range" id={key} min={key === "threshold" ? 50 : 0} max={key === "threshold" ? 90 : 100}
              value={scores[key]} disabled={key === "technical" && !qualified}
              onChange={(event) => setScores({ ...scores, [key]: Number(event.target.value) })}
              className="mt-2 w-full accent-brand"
            />
          </div>
        ))}
      </div>
      <div className="flex flex-col justify-center rounded-xl bg-slate-50 p-5 sm:p-7" aria-live="polite">
        <div className="grid grid-cols-2 gap-3 border-b border-slate-200 pb-5 text-sm text-slate-600">
          <div>Resume match<p className="mt-1 text-3xl font-bold tabular-nums text-slate-950">{match.toFixed(1)}</p></div>
          <div>{qualified ? "Final score" : "Provisional score"}<p className="mt-1 text-3xl font-bold tabular-nums text-brand">{final.toFixed(1)}</p></div>
        </div>
        <h4 className="mt-5 flex items-center gap-2 font-semibold"><Timer size={18} className="text-brand" />
          {qualified ? "Assessment unlocked" : "Awaiting recruiter review"}
        </h4>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {qualified
            ? "Resume match contributes 40% and the technical test contributes 60%."
            : `The resume match is below ${threshold}. Only the 40% resume contribution counts until the candidate takes the test.`}
          {qualified && final >= 80 && " A score of 80 or higher unlocks interview booking if the team added a scheduling link."}
        </p>
      </div>
    </div>
  );
}
