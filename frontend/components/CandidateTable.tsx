"use client";

import { useState, type ReactNode } from "react";
import { Columns2 } from "lucide-react";
import { ScoreBadge, StageBadge, IntegrityBadge } from "@/components/ui/ScoreBadge";
import { SlideOverDrawer } from "@/components/ui/SlideOverDrawer";
import type { LeaderboardCandidate as Candidate } from "@/lib/types";

function integrity(c: Candidate) {
  return <IntegrityBadge tabSwitches={c.tab_switches} pasteBursts={c.paste_burst_count} overtimeFlagged={c.overtime_flagged} />;
}

function technical(c: Candidate) {
  return c.assessment_status === "graded" ? c.technical_score.toFixed(1) : "Pending";
}

const rows: [string, (c: Candidate) => ReactNode][] = [
  ["Stage", c => <StageBadge stage={c.stage} />],
  ["Final score", c => c.assessment_status === "graded" ? <ScoreBadge score={c.final_score} /> : "Pending"],
  ["Resume (40%)", c => c.match_score.toFixed(1)],
  ["Technical (60%)", technical],
  ["Session", c => c.assessment_status === "graded" ? integrity(c) : "Pending"],
  ["Experience", c => c.years_of_experience + " years"],
  ["Skills", c => c.extracted_skills.join(", ")],
  ["Strengths", c => c.matched_strengths.join(" • ")],
  ["Skills to explore", c => c.missing_gaps.join(" • ")],
  ["Test feedback", c => c.grading_feedback],
];

export function CandidateTable({ candidates, onSelect, semanticMatches }: {
  candidates: Candidate[];
  onSelect: (candidate: Candidate) => void;
  semanticMatches?: Record<string, number> | null;
}) {
  const [ids, setIds] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState("");
  const selected = candidates.filter(c => ids.includes(c.id));
  const shown = candidates.filter(c => (!stage || c.stage === stage) &&
    [c.candidate_name, ...c.extracted_skills].join(" ").toLowerCase().includes(query.toLowerCase().trim()));

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-4 text-sm">
        <input type="search" aria-label="Search candidates" className="min-w-0 flex-auto rounded-lg border border-slate-300 px-3 py-2" placeholder="Search by name or skill" value={query} onChange={e => setQuery(e.target.value)} />
        <select aria-label="Filter by stage" className="rounded-lg border border-slate-300 px-3 py-2" value={stage} onChange={e => setStage(e.target.value)}>
          <option value="">All stages</option>
          {["Applied","Testing","Completed","Shortlisted","Rejected"].map(s => <option key={s}>{s}</option>)}
        </select>
        {ids.length > 0 && <button className="text-brand" onClick={() => setIds([])}>Clear selection</button>}
        <button className="primary-action gap-2 px-3 py-2 disabled:opacity-60" disabled={selected.length < 2} onClick={() => setOpen(true)}>
          <Columns2 size={16} /> Compare ({selected.length}/3)
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <tr>{["Candidate", ...(semanticMatches ? ["Similarity"] : []), "Final", "Resume", "Technical", "Integrity", "Stage"].map(name => <th key={name} className="px-4 py-3">{name}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {shown.map(c => (
              <tr key={c.id} onClick={() => onSelect(c)} className="cursor-pointer hover:bg-blue-50/50">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <input type="checkbox" className="size-4 shrink-0 accent-brand" aria-label={`Compare ${c.candidate_name}`}
                      checked={ids.includes(c.id)} disabled={ids.length >= 3 && !ids.includes(c.id)}
                      onClick={e => e.stopPropagation()}
                      onChange={e => setIds(e.target.checked ? [...ids,c.id] : ids.filter(id => id !== c.id))} />
                    <button className="min-w-40 text-left font-semibold hover:text-brand">
                      {c.candidate_name}
                      <span className="block text-xs font-normal text-slate-500">{c.years_of_experience} yrs · {c.extracted_skills.slice(0,3).join(", ")}</span>
                    </button>
                  </div>
                </td>
                {semanticMatches && <td className="px-4 text-brand">{semanticMatches[c.id]?.toFixed(1) ?? "—"}</td>}
                <td className="px-4">{c.assessment_status === "graded" ? <ScoreBadge score={c.final_score} suffix="" /> : "Pending"}</td>
                <td className="px-4 tabular-nums">{c.match_score.toFixed(1)}</td>
                <td className="px-4 tabular-nums">{technical(c)}</td>
                <td className="px-4">{c.assessment_status === "graded" ? integrity(c) : "—"}</td>
                <td className="px-4"><StageBadge stage={c.stage} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!shown.length && <p className="p-8 text-center text-sm text-slate-600">No matching candidates. <button className="text-brand" onClick={() => { setStage(""); setQuery(""); }}>Clear filters</button></p>}
      <SlideOverDrawer open={open} wide onClose={() => setOpen(false)} title="Compare candidates" subtitle="Review the evidence alongside each score before deciding who to interview.">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-slate-50"><tr>
            <th className="p-3">Candidate</th>
            {selected.map(c => <th className="min-w-48 p-3" key={c.id}>{c.candidate_name}</th>)}
          </tr></thead>
          <tbody>{rows.map(([label, render]) => (
            <tr key={label} className="border-b border-slate-200 align-top">
              <th scope="row" className="p-3 font-semibold">{label}</th>
              {selected.map(c => <td key={c.id} className="p-3 leading-relaxed text-slate-700">{render(c) || "—"}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </SlideOverDrawer>
    </section>
  );
}
