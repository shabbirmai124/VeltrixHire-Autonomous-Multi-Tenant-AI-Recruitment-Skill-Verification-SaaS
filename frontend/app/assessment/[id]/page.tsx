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
  Copy,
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
import { sanitizeExternalUrl } from "@/lib/url";

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(Math.max(0, totalSeconds) / 60);
  const secs = Math.max(0, totalSeconds) % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function AssessmentRoomContent() {
  const params = useParams<{ id: string }>();
  const applicationId = params.id;
  const { pushToast } = useToast();

  const [lobby, setLobby] = useState<AssessmentLobbyData | null>(null);
  const [questions, setQuestions] = useState<SanitizedQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [sandboxLang, setSandboxLang] = useState<"python" | "typescript">(
    "python"
  );
  const [sandboxCode, setSandboxCode] = useState(
    "def idempotency_key(request_id: str) -> str:\n    return f'tx:{request_id}'"
  );
  const [sandboxRes, setSandboxRes] = useState<CodeExecutionResult | null>(
    null
  );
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
  const submittingRef = useRef<boolean>(false);
  const submittedDoneRef = useRef<boolean>(false);
  const tabSwitchesRef = useRef<number>(0);
  const pasteBurstsRef = useRef<number>(0);
  const answersRef = useRef<Record<number, string>>({});
  const sandboxLangRef = useRef<"python" | "typescript">("python");
  const sandboxCodeRef = useRef<string>(sandboxCode);
  const sandboxResRef = useRef<CodeExecutionResult | null>(null);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    sandboxLangRef.current = sandboxLang;
  }, [sandboxLang]);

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
        if (
          data.sandbox_language === "typescript" ||
          data.sandbox_language === "python"
        ) {
          setSandboxLang(data.sandbox_language);
          sandboxLangRef.current = data.sandbox_language;
        }
        if (data.sandbox_code) {
          setSandboxCode(data.sandbox_code);
          sandboxCodeRef.current = data.sandbox_code;
        }
        if (data.sandbox_output) {
          const restored: CodeExecutionResult = {
            language: data.sandbox_language ?? "python",
            execution_mode: "restored_session",
            syntax_valid: true,
            stdout: data.sandbox_output,
            stderr: "",
            exit_code: 0,
            defined_symbols: [],
          };
          setSandboxRes(restored);
          sandboxResRef.current = restored;
        }
        if (data.status === "in_progress" && data.assessment_started_at) {
          startedAtRef.current = new Date(
            data.assessment_started_at
          ).getTime();
          setQuestions(data.questions);
        }
        if (data.status === "graded" || data.status === "submitted") {
          submittedDoneRef.current = true;
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Could not load verification room."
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
      if (submittingRef.current || submittedDoneRef.current) return;
      submittingRef.current = true;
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
              sandbox_language: sandboxLangRef.current,
              sandbox_code: sandboxCodeRef.current,
              sandbox_output:
                sandboxResRef.current?.stderr ||
                sandboxResRef.current?.stdout ||
                null,
            }),
          }
        );

        submittedDoneRef.current = true;
        setSubmitResult(res);
        pushToast(
          isAuto
            ? "Time expired — your assessment was auto-submitted and graded."
            : "Verification submitted and graded.",
          "success"
        );
      } catch (err) {
        const msg =
          err instanceof ApiError ? err.detail : "Failed to submit assessment.";
        setError(msg);
        pushToast(msg, "error");
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [applicationId, pushToast, questions]
  );

  useEffect(() => {
    if (lobby?.status !== "in_progress" || submitResult) {
      return;
    }

    const tick = setInterval(() => {
      if (!startedAtRef.current) return;
      const elapsedSec = Math.floor(
        (Date.now() - startedAtRef.current) / 1000
      );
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
        `Focus loss detected (#${next}). Stay on this verification tab.`,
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

  async function handleCopyReceipt(techScore: number, finalScore: number) {
    if (!lobby) return;
    const summary = [
      `VeltrixHire Verification Receipt`,
      `Candidate: ${lobby.candidate_name}`,
      `Role: ${lobby.job_title} (${lobby.company_name})`,
      `Session ID: ${applicationId}`,
      `Technical Score: ${techScore.toFixed(1)} / 100`,
      `Composite Score: ${finalScore.toFixed(1)} / 100`,
    ].join("\n");
    await navigator.clipboard.writeText(summary);
    pushToast("Verification receipt copied to clipboard.", "success");
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !lobby) {
    return (
      <div className="mx-auto max-w-xl rounded-lg border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        {error ?? "Assessment unavailable."}
      </div>
    );
  }

  const durationMinutes = Math.max(
    1,
    Math.round(lobby.time_limit_seconds / 60)
  );

  if (submitResult || lobby.status === "graded") {
    const finalScore = submitResult?.final_score ?? lobby.final_score ?? 0;
    const techScore =
      submitResult?.technical_score ?? lobby.technical_score ?? 0;
    const bookingUrl = sanitizeExternalUrl(
      submitResult?.auto_booking_url ?? null
    );

    return (
      <div className="mx-auto max-w-2xl space-y-6 rounded-lg border border-hairline bg-surface p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline pb-5">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
            <div>
              <h1 className="font-display text-2xl font-bold text-ink">
                Technical verification complete
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                {lobby.job_title} · {lobby.company_name}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyReceipt(techScore, finalScore)}
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-subtle hover:text-ink"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy receipt
          </button>
        </div>

        <dl className="grid divide-y divide-hairline border-b border-hairline pb-6 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <div className="py-3 sm:pr-6">
            <dt className="text-xs text-ink-muted">Live technical score (60%)</dt>
            <dd className="mt-2">
              <ScoreBadge score={techScore} />
            </dd>
          </div>
          <div className="py-3 sm:pl-6">
            <dt className="text-xs text-ink-muted">Final composite score</dt>
            <dd className="mt-2">
              <ScoreBadge score={finalScore} />
            </dd>
          </div>
        </dl>

        {bookingUrl && (
          <div className="space-y-3 border-b border-hairline pb-6">
            <p className="text-sm font-semibold text-ink">
              Fast-track interview unlocked (Score &ge; 80)
            </p>
            <p className="text-sm text-ink-secondary">
              Your score qualifies for immediate scheduling on{" "}
              {lobby.company_name}&apos;s engineering calendar.
            </p>
            <a
              href={bookingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-md bg-brand px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover"
            >
              <Calendar className="h-4 w-4" />
              Book final interview slot
            </a>
          </div>
        )}

        <p className="text-sm leading-relaxed text-ink-secondary">
          Your written solutions and rubric critique have been delivered to{" "}
          {lobby.company_name}&apos;s hiring leaderboard.
        </p>
      </div>
    );
  }

  if (lobby.status === "pending") {
    return (
      <div className="mx-auto max-w-2xl space-y-6 rounded-lg border border-hairline bg-surface p-8">
        <div className="border-b border-hairline pb-5">
          <p className="text-xs font-medium text-brand">
            Skill verification lobby
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-bold text-ink">
            Welcome, {lobby.candidate_name}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Role: <strong className="text-ink">{lobby.job_title}</strong> ·{" "}
            {lobby.company_name}
          </p>
        </div>

        <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 sm:hidden">
          <Laptop className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>
            We recommend completing this {durationMinutes}-minute check on a
            desktop or laptop keyboard.
          </span>
        </div>

        <div className="space-y-2.5 text-sm text-ink-secondary">
          <p className="font-semibold text-ink">Session rules</p>
          <ul className="space-y-2 text-sm text-ink-secondary">
            <li>
              1. You have{" "}
              <strong className="text-ink">{durationMinutes} minutes</strong> to
              answer 3 engineering scenarios tailored to your resume.
            </li>
            <li>
              2. The countdown is server-synced; refreshing the browser does not
              reset your remaining time.
            </li>
            <li>
              3. Switching tabs or pasting large external text blocks is recorded
              on your integrity report.
            </li>
            <li>
              4. Use the optional Python or TypeScript scratchpad below to verify
              code snippets.
            </li>
          </ul>
        </div>

        <button
          type="button"
          onClick={() => void handleStart()}
          disabled={starting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-brand px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
        >
          {starting && <Loader2 className="h-4 w-4 animate-spin" />}
          Begin {durationMinutes}-minute verification
        </button>
      </div>
    );
  }

  const answeredCount = questions.filter(
    (q) => (answers[q.id] ?? "").trim().length > 0
  ).length;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Sticky Proctored Bar */}
      <div className="sticky top-3 z-30 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hairline bg-surface/95 px-5 py-3 shadow-sm backdrop-blur">
        <div>
          <p className="text-sm font-semibold text-ink">{lobby.job_title}</p>
          <p className="text-xs text-ink-muted">
            {lobby.candidate_name} · {lobby.company_name} · {answeredCount}/
            {questions.length} answered
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="hidden sm:flex items-center gap-1">
            {questions.map((q) => {
              const filled = (answers[q.id] ?? "").trim().length > 0;
              return (
                <a
                  key={q.id}
                  href={`#scenario-${q.id}`}
                  className={`rounded px-2 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                    filled
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : "bg-surface-subtle text-ink-muted border border-hairline"
                  }`}
                >
                  Q{q.id}
                </a>
              );
            })}
          </div>

          {tabSwitches > 0 || pasteBursts > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 whitespace-nowrap">
              <ShieldAlert className="h-3.5 w-3.5" />
              {tabSwitches} tab · {pasteBursts} paste
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
              <ShieldCheck className="h-3.5 w-3.5" />
              Clean session
            </span>
          )}

          <div
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1 font-mono tabular-nums text-sm font-semibold ${
              remainingSeconds <= 120
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-hairline bg-surface-subtle text-ink"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            {formatClock(remainingSeconds)}
          </div>
        </div>
      </div>

      {tabSwitches > 0 && (
        <div className="flex items-center gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
          <span>
            Focus loss logged ({tabSwitches} event{tabSwitches === 1 ? "" : "s"}
            ). Remain on this tab until you submit.
          </span>
        </div>
      )}

      <div className="divide-y divide-hairline rounded-lg border border-hairline bg-surface">
        {questions.map((q) => {
          const val = answers[q.id] ?? "";
          const words = countWords(val);
          return (
            <div
              key={q.id}
              id={`scenario-${q.id}`}
              className="space-y-3 p-6 scroll-mt-24"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono tabular-nums text-xs font-medium text-brand">
                  Scenario {q.id} of {questions.length}
                </p>
                <span className="font-mono tabular-nums text-[11px] text-ink-muted">
                  {words} {words === 1 ? "word" : "words"}
                </span>
              </div>
              <p className="text-sm font-medium leading-relaxed text-ink">
                {q.question}
              </p>
              <textarea
                rows={5}
                value={val}
                onPaste={handlePasteDetect}
                onChange={(e) =>
                  setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                }
                placeholder="Write your debugging steps, failure-mode tradeoffs, or concise implementation..."
                className="w-full rounded-md border border-hairline-strong bg-surface-subtle/40 p-3.5 font-mono text-xs leading-relaxed text-ink placeholder-ink-muted focus:border-brand focus:bg-surface focus:outline-none"
              />
            </div>
          );
        })}
      </div>

      {/* Interactive Code Sandbox (Midnight Navy editor block inside light sheet) */}
      <div className="space-y-3 rounded-lg border border-hairline bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Terminal className="h-4 w-4 text-ink-secondary" />
            Code scratchpad (optional)
          </div>
          <div className="flex items-center gap-2">
            <select
              value={sandboxLang}
              onChange={(e) =>
                setSandboxLang(e.target.value as "python" | "typescript")
              }
              className="rounded-md border border-hairline-strong bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
            >
              <option value="python">Python 3.12</option>
              <option value="typescript">TypeScript</option>
            </select>
            <button
              type="button"
              onClick={() => void handleRunSandbox()}
              disabled={runningCode}
              className="inline-flex items-center gap-1.5 rounded-md border border-hairline-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle disabled:opacity-60"
            >
              {runningCode ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Run check
            </button>
          </div>
        </div>

        <textarea
          rows={5}
          value={sandboxCode}
          onChange={(e) => setSandboxCode(e.target.value)}
          className="w-full rounded-md border border-navy-elevated bg-navy p-3.5 font-mono text-xs leading-relaxed text-ink-inverse focus:border-brand focus:outline-none"
        />

        {sandboxRes && (
          <div
            className={`rounded-md border p-3 font-mono text-xs ${
              sandboxRes.syntax_valid && sandboxRes.exit_code === 0
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-rose-200 bg-rose-50 text-rose-900"
            }`}
          >
            <p className="text-[11px] font-medium opacity-80">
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
        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-brand px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
      >
        {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
        Submit answers for review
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
