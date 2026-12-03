"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileDown,
  Loader2,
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
import { sanitizeExternalUrl } from "@/lib/url";

interface CandidateDrawerProps {
  candidate: LeaderboardCandidate | null;
  jobTitle: string;
  readOnly?: boolean;
  initialNotes?: ApplicationNote[];
  onClose: () => void;
  onDownloadResume?: (candidateId: string) => Promise<void>;
  onStageChange?: (candidateId: string, stage: ApplicationStage) => Promise<void>;
}

export function CandidateDrawer({
  candidate,
  jobTitle,
  readOnly = false,
  initialNotes,
  onClose,
  onDownloadResume,
  onStageChange,
}: CandidateDrawerProps) {
  if (!candidate) {
    return null;
  }

  return (
    <CandidateDrawerBody
      key={candidate.id}
      candidate={candidate}
      jobTitle={jobTitle}
      readOnly={readOnly}
      initialNotes={initialNotes}
      onClose={onClose}
      onDownloadResume={onDownloadResume}
      onStageChange={onStageChange}
    />
  );
}

interface CandidateDrawerBodyProps extends Omit<CandidateDrawerProps, "candidate"> {
  candidate: LeaderboardCandidate;
}

function CandidateDrawerBody({
  candidate,
  jobTitle,
  readOnly = false,
  initialNotes,
  onClose,
  onDownloadResume,
  onStageChange,
}: CandidateDrawerBodyProps) {
  const { pushToast } = useToast();
  const [downloading, setDownloading] = useState(false);
  const [updatingStage, setUpdatingStage] = useState<ApplicationStage | null>(
    null
  );
  const [fetchedNotes, setFetchedNotes] = useState<ApplicationNote[]>([]);
  const [noteInput, setNoteInput] = useState("");
  const [savingNote, setSavingNote] = useState(false);

  const notes = readOnly ? initialNotes ?? [] : fetchedNotes;
  const candidateId = candidate.id;

  useEffect(() => {
    if (readOnly) {
      return;
    }
    let active = true;
    apiRequest<ApplicationNote[]>(`/api/v1/applications/${candidateId}/notes`, {
      auth: true,
    })
      .then((rows) => {
        if (active) setFetchedNotes(rows);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [candidateId, readOnly]);

  const safeProfileUrl = sanitizeExternalUrl(candidate.linkedin_github_url);

  async function handleDownload() {
    if (!onDownloadResume) return;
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
      setFetchedNotes((prev) => [created, ...prev]);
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
      <div className="space-y-6 divide-y divide-hairline">
        {/* Top Metadata, Scores & Actions */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <StageBadge stage={candidate.stage} />
              <IntegrityBadge
                tabSwitches={candidate.tab_switches}
                pasteBursts={candidate.paste_burst_count}
                overtimeFlagged={candidate.overtime_flagged}
              />
            </div>
            {candidate.ai_latency_ms > 0 && (
              <span className="font-mono tabular-nums text-xs text-ink-muted">
                Evaluated in {(candidate.ai_latency_ms / 1000).toFixed(1)}s
              </span>
            )}
          </div>

          <dl className="grid grid-cols-3 divide-x divide-hairline rounded-md border border-hairline bg-surface-subtle/70">
            <div className="p-3.5 text-center">
              <dt className="text-xs text-ink-muted">Final composite</dt>
              <dd className="mt-1.5 flex justify-center">
                <ScoreBadge score={candidate.final_score} />
              </dd>
            </div>
            <div className="p-3.5 text-center">
              <dt className="text-xs text-ink-muted">Resume (40%)</dt>
              <dd className="mt-1.5 flex justify-center">
                <ScoreBadge score={candidate.match_score} />
              </dd>
            </div>
            <div className="p-3.5 text-center">
              <dt className="text-xs text-ink-muted">Technical (60%)</dt>
              <dd className="mt-1.5 flex justify-center">
                <ScoreBadge score={candidate.technical_score} />
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-2">
            {candidate.has_resume_pdf && onDownloadResume && (
              <button
                type="button"
                onClick={() => void handleDownload()}
                disabled={downloading}
                className="inline-flex items-center gap-1.5 rounded-md border border-hairline-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink disabled:opacity-60"
              >
                {downloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileDown className="h-3.5 w-3.5" />
                )}
                Download resume (60s URL)
              </button>
            )}

            {safeProfileUrl && (
              <a
                href={safeProfileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-hairline-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
              >
                Profile
                <ExternalLink className="h-3 w-3" />
              </a>
            )}

            {!readOnly && onStageChange && (
              <>
                <button
                  type="button"
                  onClick={() => void handleStage("Shortlisted")}
                  disabled={updatingStage !== null}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Shortlist
                </button>
                <a
                  href={`mailto:${candidate.candidate_email}?subject=${interviewSubject}&body=${interviewBody}`}
                  className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-brand-hover"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  Book interview
                </a>
                <button
                  type="button"
                  onClick={() => void handleStage("Rejected")}
                  disabled={updatingStage !== null}
                  className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-800 transition-colors hover:bg-rose-100 disabled:opacity-60"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject
                </button>
              </>
            )}
          </div>
        </section>

        {/* Resume Evaluation */}
        <section className="space-y-4 pt-6">
          <h3 className="font-display text-sm font-semibold text-ink">
            Resume evaluation &amp; career signals
          </h3>
          {candidate.ai_reasoning_summary && (
            <p className="text-sm leading-relaxed text-ink-secondary">
              {candidate.ai_reasoning_summary}
            </p>
          )}
          {candidate.strongest_project && (
            <div className="border-t border-hairline pt-3">
              <p className="text-xs font-medium text-ink-muted">
                Strongest verified project
              </p>
              <p className="mt-1 text-sm text-ink">
                {candidate.strongest_project}
              </p>
            </div>
          )}

          <div className="grid gap-6 pt-2 sm:grid-cols-2">
            <div>
              <p className="text-xs font-semibold text-emerald-700">
                Matched strengths
              </p>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-ink-secondary">
                {candidate.matched_strengths.map((s) => (
                  <li key={s}>· {s}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-xs font-semibold text-amber-700">
                Missing gaps
              </p>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-ink-secondary">
                {candidate.missing_gaps.map((g) => (
                  <li key={g}>· {g}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Technical Assessment Transcript */}
        <section className="space-y-4 pt-6">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-ink">
              Technical assessment transcript
            </h3>
            {candidate.time_taken_seconds !== null && (
              <span className="font-mono tabular-nums text-xs text-ink-muted">
                Completed in {Math.floor(candidate.time_taken_seconds / 60)}m{" "}
                {candidate.time_taken_seconds % 60}s
              </span>
            )}
          </div>

          {candidate.grading_feedback && (
            <div className="rounded-md border border-hairline bg-surface-subtle p-3.5">
              <p className="text-xs font-semibold text-ink">
                Principal engineer critique
              </p>
              <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
                {candidate.grading_feedback}
              </p>
            </div>
          )}

          {candidate.question_evaluations.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <span>
                No completed technical transcript yet (current stage:{" "}
                {candidate.stage}).
              </span>
            </div>
          ) : (
            <div className="divide-y divide-hairline rounded-md border border-hairline bg-surface">
              {candidate.question_evaluations.map((item) => (
                <div key={item.question_id} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-xs font-semibold text-ink">
                      Q{item.question_id}. {item.question}
                    </p>
                    <ScoreBadge score={item.score} />
                  </div>
                  <div className="rounded bg-surface-subtle p-3">
                    <p className="text-xs font-medium text-ink-muted">
                      Candidate response
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-ink">
                      {item.answer || "(Empty answer)"}
                    </p>
                  </div>
                  <p className="text-xs text-ink-secondary">
                    <span className="font-medium text-ink">Critique: </span>
                    {item.critique}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Hiring Team Audit Notes */}
        {(!readOnly || notes.length > 0) && (
          <section className="space-y-3 pt-6">
            <h3 className="font-display text-sm font-semibold text-ink">
              Hiring team notes
            </h3>
            {!readOnly && (
              <form
                onSubmit={(e) => void handleAddNote(e)}
                className="flex gap-2"
              >
                <input
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Add reviewer note for your hiring team..."
                  className="flex-1 rounded-md border border-hairline-strong bg-surface px-3 py-2 text-xs text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={savingNote || noteInput.trim().length < 2}
                  className="rounded-md bg-brand px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
                >
                  {savingNote ? "Saving..." : "Post"}
                </button>
              </form>
            )}

            {notes.length > 0 && (
              <div className="divide-y divide-hairline border-t border-hairline pt-2">
                {notes.map((n) => (
                  <div key={n.id} className="py-2.5 text-xs">
                    <p className="font-medium text-ink">{n.author_email}</p>
                    <p className="mt-1 text-ink-secondary">{n.note}</p>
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
