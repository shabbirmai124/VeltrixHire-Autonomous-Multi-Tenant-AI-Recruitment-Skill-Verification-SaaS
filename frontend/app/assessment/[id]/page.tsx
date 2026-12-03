"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
} from "react";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Laptop,
  Loader2,
  Play,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { ScoreBadge } from "@/components/ui/ScoreBadge";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { ApiError, apiRequest } from "@/lib/api";
import type {
  AssessmentLobbyData,
  AssessmentStartData,
  AssessmentSubmitResult,
  CodeExecutionResult,
  SanitizedQuestion,
} from "@/lib/types";

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(Math.max(0, totalSeconds) / 60);
  const secs = Math.max(0, totalSeconds) % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function AssessmentRoomContent() {
  const params = useParams<{ id: string }>();
  const applicationId = params.id;
  const { pushToast } = useToast();

  const [lobby, setLobby] = useState<AssessmentLobbyData | null>(null);
  const [questions, setQuestions] = useState<SanitizedQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [sandboxLang, setSandboxLang] = useState<"python" | "typescript">("python");
  const [sandboxCode, setSandboxCode] = useState(
    "def idempotency_key(request_id: str) -> str:\n    return f'tx:{request_id}'"
  );
  const [sandboxRes, setSandboxRes] = useState<CodeExecutionResult | null>(null);
  const [runningCode, setRunningCode] = useState(false);

  const [remainingSeconds, setRemainingSeconds] = useState<number>(720);
  const [tabSwitches, setTabSwitches] = useState<number>(0);
  const [pasteBursts, setPasteBursts] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitResult, setSubmitResult] =
    useState<AssessmentSubmitResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const startedAtRef = useRef<number | null>(null);
  const limitSecondsRef = useRef<number>(720);
  const autoSubmittedRef = useRef<boolean>(false);
  const tabSwitchesRef = useRef<number>(0);
  const pasteBurstsRef = useRef<number>(0);
  const answersRef = useRef<Record<number, string>>({});
  const sandboxCodeRef = useRef<string>(sandboxCode);
  const sandboxResRef = useRef<CodeExecutionResult | null>(null);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    sandboxCodeRef.current = sandboxCode;
  }, [sandboxCode]);

  useEffect(() => {
    sandboxResRef.current = sandboxRes;
  }, [sandboxRes]);

  useEffect(() => {
    let active = true;
    apiRequest<AssessmentLobbyData>(`/api/v1/assessments/${applicationId}`)
      .then((data) => {
        if (!active) return;
        setLobby(data);
        setTabSwitches(data.tab_switches);
        tabSwitchesRef.current = data.tab_switches;
        setPasteBursts(data.paste_burst_count);
        pasteBurstsRef.current = data.paste_burst_count;
        limitSecondsRef.current = data.time_limit_seconds;
        setRemainingSeconds(data.remaining_seconds);
        if (data.status === "in_progress" && data.assessment_started_at) {
          startedAtRef.current = new Date(data.assessment_started_at).getTime();
          setQuestions(data.questions);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Could not load verification room."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applicationId]);

  const submitAssessment = useCallback(
    async (isAuto = false) => {
      if (submitting || submitResult) return;
      setSubmitting(true);
      try {
        const answerPayload = questions.map((q) => ({
          question_id: q.id,
          answer: answersRef.current[q.id] ?? "",
        }));

        const res = await apiRequest<AssessmentSubmitResult>(
          `/api/v1/assessments/${applicationId}/submit`,
          {
            method: "POST",
            body: JSON.stringify({
              answers: answerPayload,
              tab_switches: tabSwitchesRef.current,
              paste_burst_count: pasteBurstsRef.current,
              sandbox_language: sandboxLang,
              sandbox_code: sandboxCodeRef.current,
              sandbox_output:
                sandboxResRef.current?.stderr ||
                sandboxResRef.current?.stdout ||
                null,
            }),
          }
        );

        setSubmitResult(res);
        pushToast(
          isAuto
            ? "Time expired — your assessment was auto-submitted and graded."
            : "Verification submitted and graded!",
          "success"
        );
      } catch (err) {
        const msg =
          err instanceof ApiError ? err.detail : "Failed to submit assessment.";
        setError(msg);
        pushToast(msg, "error");
      } finally {
        setSubmitting(false);
      }
    },
    [applicationId, pushToast, questions, sandboxLang, submitResult, submitting]
  );

  useEffect(() => {
    if (lobby?.status !== "in_progress" || submitResult) {
      return;
    }

    const tick = setInterval(() => {
      if (!startedAtRef.current) return;
      const elapsedSec = Math.floor((Date.now() - startedAtRef.current) / 1000);
      const nextRemaining = Math.max(0, limitSecondsRef.current - elapsedSec);
      setRemainingSeconds(nextRemaining);

      if (nextRemaining <= 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void submitAssessment(true);
      }
    }, 1000);

    return () => clearInterval(tick);
  }, [lobby?.status, submitAssessment, submitResult]);

  useEffect(() => {
    if (lobby?.status !== "in_progress" || submitResult) {
      return;
    }

    function handleVisibilityChange() {
      if (!document.hidden) return;
      const next = tabSwitchesRef.current + 1;
      tabSwitchesRef.current = next;
      setTabSwitches(next);
      pushToast(
        `Focus loss detected (#${next}). Please stay on this verification tab.`,
        "error"
      );

      void apiRequest(`/api/v1/assessments/${applicationId}/telemetry`, {
        method: "POST",
        body: JSON.stringify({
          tab_switches: next,
          paste_burst_count: pasteBurstsRef.current,
        }),
      }).catch(() => undefined);
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [applicationId, lobby?.status, pushToast, submitResult]);

  async function handleStart() {
    setStarting(true);
    setError(null);
    try {
      const started = await apiRequest<AssessmentStartData>(
        `/api/v1/assessments/${applicationId}/start`,
        { method: "POST" }
      );
      startedAtRef.current = new Date(started.assessment_started_at).getTime();
      limitSecondsRef.current = started.time_limit_seconds;
      setRemainingSeconds(started.remaining_seconds);
      setQuestions(started.questions);
      setLobby((prev) =>
        prev
          ? {
              ...prev,
              status: "in_progress",
              assessment_started_at: started.assessment_started_at,
            }
          : prev
      );
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.detail : "Could not start assessment.";
      setError(msg);
      pushToast(msg, "error");
    } finally {
      setStarting(false);
    }
  }

  async function handleRunSandbox() {
    setRunningCode(true);
    try {
      const res = await apiRequest<CodeExecutionResult>(
        `/api/v1/assessments/${applicationId}/run-code`,
        {
          method: "POST",
          body: JSON.stringify({
            language: sandboxLang,
            code: sandboxCode,
          }),
        }
      );
      setSandboxRes(res);
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Sandbox execution failed.",
        "error"
      );
    } finally {
      setRunningCode(false);
    }
  }

  function handlePasteDetect(e: ClipboardEvent<HTMLTextAreaElement>) {
    const pasted = e.clipboardData.getData("text");
    if (pasted.length > 150) {
      const next = pasteBurstsRef.current + 1;
      pasteBurstsRef.current = next;
      setPasteBursts(next);
      pushToast(
        "Large external paste detected and logged to your integrity report.",
        "error"
      );
      void apiRequest(`/api/v1/assessments/${applicationId}/telemetry`, {
        method: "POST",
        body: JSON.stringify({
          tab_switches: tabSwitchesRef.current,
          paste_burst_count: next,
        }),
      }).catch(() => undefined);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !lobby) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-500/30 bg-rose-500/10 p-8 text-sm text-rose-200">
        {error ?? "Assessment unavailable."}
      </div>
    );
  }

  if (submitResult || lobby.status === "graded") {
    const finalScore = submitResult?.final_score ?? lobby.final_score ?? 0;
    const techScore =
      submitResult?.technical_score ?? lobby.technical_score ?? 0;
    const bookingUrl = submitResult?.auto_booking_url ?? null;

    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-emerald-500/30 bg-slate-900/70 p-8 space-y-5">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-8 w-8 text-emerald-400" />
          <div>
            <h1 className="text-2xl font-bold text-white">
              Technical Verification Complete
            </h1>
            <p className="text-sm text-slate-400">
              {lobby.job_title} at {lobby.company_name}
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <p className="text-xs text-slate-400">Live Technical Score (60%)</p>
            <div className="mt-2">
              <ScoreBadge score={techScore} />
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
            <p className="text-xs text-slate-400">Final Composite Veltrix Score</p>
            <div className="mt-2">
              <ScoreBadge score={finalScore} />
            </div>
          </div>
        </div>

        {bookingUrl && (
          <div className="rounded-xl border border-indigo-500/40 bg-indigo-950/30 p-5 space-y-3">
            <p className="text-sm font-semibold text-white">
              Fast-Track Interview Unlocked (Score &ge; 80)
            </p>
            <p className="text-xs text-slate-300">
              You scored in the top tier! Book your final engineering interview
              directly on {lobby.company_name}&apos;s calendar without waiting.
            </p>
            <a
              href={bookingUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Calendar className="h-4 w-4" />
              Book Final Interview Slot
            </a>
          </div>
        )}

        <p className="text-sm leading-relaxed text-slate-300">
          Your written solutions and AI engineering rubric critique have been
          delivered to {lobby.company_name}&apos;s hiring leaderboard.
        </p>
      </div>
    );
  }

  if (lobby.status === "pending") {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-slate-800 bg-slate-900/60 p-8 space-y-6">
        <div>
          <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
            Skill Verification Lobby
          </span>
          <h1 className="mt-4 text-2xl font-bold text-white">
            Welcome, {lobby.candidate_name}
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Role: <strong>{lobby.job_title}</strong> at{" "}
            <strong>{lobby.company_name}</strong>
          </p>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200 sm:hidden">
          <Laptop className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <span>
            For best typing comfort on architecture &amp; coding scenarios, we
            recommend completing this 12-minute check on a laptop or desktop.
          </span>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-5 space-y-2.5 text-sm text-slate-300">
          <p className="font-semibold text-white">Before You Begin:</p>
          <p>• You have <strong>12 minutes</strong> to answer 3 tailored engineering scenarios.</p>
          <p>• The timer is server-synced — refreshing the page does not reset the clock.</p>
          <p>• Switching browser tabs or pasting large external blocks is logged to your integrity badge.</p>
          <p>• An optional isolated code sandbox is available to test Python/TS snippets.</p>
        </div>

        <button
          type="button"
          onClick={() => void handleStart()}
          disabled={starting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
        >
          {starting && <Loader2 className="h-4 w-4 animate-spin" />}
          Begin 12-Minute Verification
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Sticky Proctored Top Bar */}
      <div className="sticky top-3 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/95 px-5 py-3.5 shadow-xl backdrop-blur">
        <div>
          <p className="text-sm font-semibold text-white">{lobby.job_title}</p>
          <p className="text-xs text-slate-400">
            {lobby.candidate_name} · {lobby.company_name}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {tabSwitches > 0 || pasteBursts > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300">
              <ShieldAlert className="h-3.5 w-3.5" />
              {tabSwitches} tab · {pasteBursts} paste
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Session Verified
            </span>
          )}

          <div
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-sm font-bold ${
              remainingSeconds <= 120
                ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
                : "border-indigo-500/40 bg-indigo-500/10 text-indigo-200"
            }`}
          >
            <Clock className="h-4 w-4" />
            {formatClock(remainingSeconds)}
          </div>
        </div>
      </div>

      {tabSwitches > 0 && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            Tab switch warning: {tabSwitches} focus loss event(s) logged. Stay on
            this screen until you submit.
          </span>
        </div>
      )}

      <div className="space-y-5">
        {questions.map((q) => (
          <div
            key={q.id}
            className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold uppercase tracking-wide text-indigo-300">
                Scenario {q.id} of {questions.length}
              </span>
            </div>
            <p className="text-sm font-medium leading-relaxed text-white">
              {q.question}
            </p>
            <textarea
              rows={5}
              value={answers[q.id] ?? ""}
              onPaste={handlePasteDetect}
              onChange={(e) =>
                setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
              }
              placeholder="Write your debugging steps, failure-mode tradeoffs, or concise code/pseudocode..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-100 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        ))}
      </div>

      {/* Interactive Code Sandbox (E2B / AST Syntax Check) */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Terminal className="h-4 w-4 text-indigo-400" />
            Code Sandbox Scratchpad (Optional Verification)
          </div>
          <div className="flex items-center gap-2">
            <select
              value={sandboxLang}
              onChange={(e) =>
                setSandboxLang(e.target.value as "python" | "typescript")
              }
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="python">Python 3.12</option>
              <option value="typescript">TypeScript</option>
            </select>
            <button
              type="button"
              onClick={() => void handleRunSandbox()}
              disabled={runningCode}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-60"
            >
              {runningCode ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Run Check
            </button>
          </div>
        </div>

        <textarea
          rows={5}
          value={sandboxCode}
          onChange={(e) => setSandboxCode(e.target.value)}
          className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-emerald-200 focus:border-indigo-500 focus:outline-none"
        />

        {sandboxRes && (
          <div
            className={`rounded-xl border p-3 font-mono text-xs ${
              sandboxRes.syntax_valid && sandboxRes.exit_code === 0
                ? "border-emerald-500/30 bg-emerald-950/20 text-emerald-200"
                : "border-rose-500/30 bg-rose-950/20 text-rose-200"
            }`}
          >
            <p className="text-[10px] uppercase tracking-wide opacity-75">
              Mode: {sandboxRes.execution_mode}
            </p>
            <pre className="mt-1 whitespace-pre-wrap">
              {sandboxRes.stderr || sandboxRes.stdout}
            </pre>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => void submitAssessment(false)}
        disabled={submitting}
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
      >
        {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
        Submit Answers for AI Engineering Review
      </button>
    </div>
  );
}

export default function AssessmentRoomPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-4">
          <Skeleton className="h-12 w-64" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <AssessmentRoomContent />
    </Suspense>
  );
}
