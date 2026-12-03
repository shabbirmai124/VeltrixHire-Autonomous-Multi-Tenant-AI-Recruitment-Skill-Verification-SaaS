"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileDown,
  Loader2,
  MessageSquarePlus,
  XCircle,
} from "lucide-react";
import {
  IntegrityBadge,
  ScoreBadge,
  StageBadge,
} from "@/components/ui/ScoreBadge";
import { SlideOverDrawer } from "@/components/ui/SlideOverDrawer";
import { useToast } from "@/components/ui/ToastProvider";
import { ApiError, apiRequest } from "@/lib/api";
import type {
  ApplicationNote,
  ApplicationStage,
  LeaderboardCandidate,
} from "@/lib/types";

interface CandidateDrawerProps {
  candidate: LeaderboardCandidate | null;
  jobTitle: string;
  readOnly?: boolean;
  onClose: () => void;
  onDownloadResume?: (candidateId: string) => Promise<void>;
  onStageChange?: (candidateId: string, stage: ApplicationStage) => Promise<void>;
}

export function CandidateDrawer({
  candidate,
  jobTitle,
  readOnly = false,
  onClose,
  onDownloadResume,
  onStageChange,
}: CandidateDrawerProps) {
  const { pushToast } = useToast();
  const [downloading, setDownloading] = useState(false);
  const [updatingStage, setUpdatingStage] = useState<ApplicationStage | null>(null);
  const [notes, setNotes] = useState<ApplicationNote[]>([]);
  const [noteInput, setNoteInput] = useState("");
  const [savingNote, setSavingNote] = useState(false);

  const candidateId = candidate?.id ?? null;

  useEffect(() => {
    if (!candidateId || readOnly) {
      return;
    }
    let active = true;
    apiRequest<ApplicationNote[]>(`/api/v1/applications/${candidateId}/notes`, {
      auth: true,
    })
      .then((rows) => {
        if (active) setNotes(rows);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [candidateId, readOnly]);

  if (!candidate) {
    return null;
  }

  async function handleDownload() {
    if (!onDownloadResume || !candidate) return;
    setDownloading(true);
    try {
      await onDownloadResume(candidate.id);
    } finally {
      setDownloading(false);
    }
  }

  async function handleStage(stage: ApplicationStage) {
    if (!onStageChange || !candidate) return;
    setUpdatingStage(stage);
    try {
      await onStageChange(candidate.id, stage);
    } finally {
      setUpdatingStage(null);
    }
  }

  async function handleAddNote(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!candidate || noteInput.trim().length < 2) return;
    setSavingNote(true);
    try {
      const created = await apiRequest<ApplicationNote>(
        `/api/v1/applications/${candidate.id}/notes`,
        {
          method: "POST",
          auth: true,
          body: JSON.stringify({ note: noteInput.trim() }),
        }
      );
      setNotes((prev) => [created, ...prev]);
      setNoteInput("");
      pushToast("Team review note saved.", "success");
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Could not save team note.",
        "error"
      );
    } finally {
      setSavingNote(false);
    }
  }

  const interviewSubject = encodeURIComponent(
    `Interview Invitation: ${jobTitle} via VeltrixHire`
  );
  const interviewBody = encodeURIComponent(
    `Hi ${candidate.candidate_name},\n\nWe reviewed your VeltrixHire technical verification for ${jobTitle} and would love to invite you for an engineering interview.\n\nPlease reply with your preferred time slots this week.\n\nBest regards`
  );

  return (
    <SlideOverDrawer
      open={Boolean(candidate)}
      onClose={onClose}
      title={candidate.candidate_name}
      subtitle={`${candidate.candidate_email} · ${candidate.years_of_experience} yrs exp`}
    >
      <div className="space-y-6">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <StageBadge stage={candidate.stage} />
              <IntegrityBadge
                tabSwitches={candidate.tab_switches}
                pasteBursts={candidate.paste_burst_count}
                overtimeFlagged={candidate.overtime_flagged}
              />
            </div>
            {candidate.ai_latency_ms > 0 && (
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400">
                <Clock className="h-3 w-3" />
                Analyzed in {(candidate.ai_latency_ms / 1000).toFixed(1)}s · Gemini 2.5 Flash + pgvector
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-400">
                Final Veltrix
              </p>
              <div className="mt-1.5">
                <ScoreBadge score={candidate.final_score} />
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-400">
                CV Match (40%)
              </p>
              <div className="mt-1.5">
                <ScoreBadge score={candidate.match_score} />
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-400">
                Live Test (60%)
              </p>
              <div className="mt-1.5">
                <ScoreBadge score={candidate.technical_score} />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            {candidate.has_resume_pdf && onDownloadResume && (
              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={downloading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-60"
              >
                {downloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileDown className="h-3.5 w-3.5" />
                )}
                Download Resume (60s Signed URL)
              </button>
            )}

            {candidate.linkedin_github_url && (
              <a
                href={candidate.linkedin_github_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
              >
                Profile Link
                <ExternalLink className="h-3 w-3" />
              </a>
            )}

            {!readOnly && onStageChange && (
              <>
                <button
                  type="button"
                  onClick={() => void handleStage("Shortlisted")}
                  disabled={updatingStage !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Shortlist
                </button>
                <a
                  href={`mailto:${candidate.candidate_email}?subject=${interviewSubject}&body=${interviewBody}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  Book Interview
                </a>
                <button
                  type="button"
                  onClick={() => void handleStage("Rejected")}
                  disabled={updatingStage !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-60"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject
                </button>
              </>
            )}
          </div>
        </div>

        {/* Executive AI Verdict & CV Details */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-white">
            Executive AI Verdict &amp; Career Signals
          </h3>
          {candidate.ai_reasoning_summary && (
            <p className="rounded-xl border border-slate-800 bg-slate-900/40 p-3.5 text-sm leading-relaxed text-slate-300">
              {candidate.ai_reasoning_summary}
            </p>
          )}
          {candidate.strongest_project && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3.5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Strongest Verified Project
              </p>
              <p className="mt-1 text-sm text-slate-200">
                {candidate.strongest_project}
              </p>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
              <p className="text-xs font-semibold text-emerald-300">
                Matched Strengths
              </p>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                {candidate.matched_strengths.map((s) => (
                  <li key={s}>• {s}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5">
              <p className="text-xs font-semibold text-amber-300">
                Missing Gaps
              </p>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                {candidate.missing_gaps.map((g) => (
                  <li key={g}>• {g}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Verified Technical Assessment Transcript */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">
              Verified Technical Assessment Transcript
            </h3>
            {candidate.time_taken_seconds !== null && (
              <span className="font-mono text-xs text-slate-400">
                Completed in {Math.floor(candidate.time_taken_seconds / 60)}m{" "}
                {candidate.time_taken_seconds % 60}s
              </span>
            )}
          </div>

          {candidate.grading_feedback && (
            <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-3.5">
              <p className="text-xs font-semibold text-indigo-300">
                AI Principal Engineer Critique
              </p>
              <p className="mt-1 text-sm leading-relaxed text-slate-200">
                {candidate.grading_feedback}
              </p>
            </div>
          )}

          {candidate.question_evaluations.length === 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/40 p-4 text-xs text-slate-400">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              <span>
                No completed technical test transcript yet (candidate stage:{" "}
                {candidate.stage}).
              </span>
            </div>
          ) : (
            <div className="space-y-3">
              {candidate.question_evaluations.map((item) => (
                <div
                  key={item.question_id}
                  className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-xs font-semibold text-white">
                      Q{item.question_id}: {item.question}
                    </p>
                    <ScoreBadge score={item.score} />
                  </div>
                  <div className="rounded-lg border border-slate-800/80 bg-slate-950/70 p-3">
                    <p className="text-[11px] uppercase tracking-wide text-slate-500">
                      Candidate Answer
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-300">
                      {item.answer || "(Empty answer)"}
                    </p>
                  </div>
                  <p className="text-xs text-slate-400">
                    <span className="font-medium text-indigo-300">Critique: </span>
                    {item.critique}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Collaborative Team Notes */}
        {!readOnly && (
          <section className="space-y-3 border-t border-slate-800 pt-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <MessageSquarePlus className="h-4 w-4 text-indigo-400" />
              Hiring Team Audit Notes
            </h3>
            <form
              onSubmit={(e) => void handleAddNote(e)}
              className="flex gap-2"
            >
              <input
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Add reviewer note for your hiring team..."
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingNote || noteInput.trim().length < 2}
                className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                {savingNote ? "Saving..." : "Post"}
              </button>
            </form>

            {notes.length > 0 && (
              <div className="space-y-2">
                {notes.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs"
                  >
                    <p className="font-medium text-indigo-300">{n.author_email}</p>
                    <p className="mt-1 text-slate-200">{n.note}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </SlideOverDrawer>
  );
}
