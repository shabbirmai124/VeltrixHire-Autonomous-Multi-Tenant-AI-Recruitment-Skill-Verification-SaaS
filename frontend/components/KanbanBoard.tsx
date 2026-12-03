"use client";

import { useState, type DragEvent } from "react";
import { ScoreBadge } from "@/components/ui/ScoreBadge";
import type { ApplicationStage, LeaderboardCandidate } from "@/lib/types";

const STAGES: ApplicationStage[] = [
  "Applied",
  "Testing",
  "Completed",
  "Shortlisted",
  "Rejected",
];

interface KanbanBoardProps {
  candidates: LeaderboardCandidate[];
  readOnly?: boolean;
  onSelectCandidate: (candidate: LeaderboardCandidate) => void;
  onStageChange?: (candidateId: string, stage: ApplicationStage) => Promise<void>;
}

export function KanbanBoard({
  candidates,
  readOnly = false,
  onSelectCandidate,
  onStageChange,
}: KanbanBoardProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [hoverStage, setHoverStage] = useState<ApplicationStage | null>(null);

  function handleDragStart(e: DragEvent<HTMLDivElement>, id: string) {
    if (readOnly) return;
    setDraggingId(id);
    e.dataTransfer.setData("text/plain", id);
  }

  async function handleDrop(
    e: DragEvent<HTMLDivElement>,
    targetStage: ApplicationStage
  ) {
    e.preventDefault();
    setHoverStage(null);
    if (readOnly || !onStageChange) return;
    const candidateId = e.dataTransfer.getData("text/plain") || draggingId;
    setDraggingId(null);
    if (!candidateId) return;
    const current = candidates.find((c) => c.id === candidateId);
    if (!current || current.stage === targetStage) return;
    await onStageChange(candidateId, targetStage);
  }

  return (
    <div className="grid gap-4 md:grid-cols-5">
      {STAGES.map((stage) => {
        const items = candidates.filter((c) => c.stage === stage);
        const isTarget = hoverStage === stage;
        return (
          <div
            key={stage}
            onDragOver={(e) => {
              if (!readOnly) {
                e.preventDefault();
                setHoverStage(stage);
              }
            }}
            onDragLeave={() => setHoverStage(null)}
            onDrop={(e) => void handleDrop(e, stage)}
            className={`flex min-h-[260px] flex-col rounded-2xl border p-3 transition ${
              isTarget
                ? "border-indigo-500 bg-indigo-950/20"
                : "border-slate-800 bg-slate-900/40"
            }`}
          >
            <div className="mb-3 flex items-center justify-between px-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                {stage}
              </span>
              <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
                {items.length}
              </span>
            </div>

            <div className="flex-1 space-y-2.5">
              {items.map((cand) => (
                <div
                  key={cand.id}
                  draggable={!readOnly}
                  onDragStart={(e) => handleDragStart(e, cand.id)}
                  onClick={() => onSelectCandidate(cand)}
                  className="cursor-pointer rounded-xl border border-slate-800 bg-slate-950/80 p-3 transition hover:border-indigo-500/50"
                >
                  <p className="text-xs font-semibold text-white">
                    {cand.candidate_name}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-400">
                    {cand.years_of_experience} yrs ·{" "}
                    {cand.extracted_skills.slice(0, 2).join(", ")}
                  </p>
                  <div className="mt-2 flex items-center justify-between">
                    <ScoreBadge score={cand.final_score} suffix="" />
                    {!readOnly && onStageChange && (
                      <select
                        aria-label={`Move ${cand.candidate_name} stage`}
                        value={cand.stage}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          void onStageChange(
                            cand.id,
                            e.target.value as ApplicationStage
                          )
                        }
                        className="rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300"
                      >
                        {STAGES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
