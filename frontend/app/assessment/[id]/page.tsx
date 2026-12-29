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
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { CodeSandboxEditor } from "@/components/CodeSandboxEditor";
import { ScoreBadge } from "@/components/ui/ScoreBadge";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { ApiError, apiRequest } from "@/lib/api";
import { sanitizeExternalUrl } from "@/lib/url";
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
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draftStorageKey = `veltrix_draft_answers_${applicationId}`;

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
    if (lobby?.status !== "in_progress" || submitResult) return;
    try {
      window.localStorage.setItem(draftStorageKey, JSON.stringify(answers));
    } catch {
      // Ignore storage quota/privacy mode errors
    }
  }, [answers, draftStorageKey, lobby?.status, submitResult]);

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
          data.sandbox_language === "python" ||
          data.sandbox_language === "typescript"
        ) {
          setSandboxLang(data.sandbox_language);
        }
        if (data.sandbox_code) {
          setSandboxCode(data.sandbox_code);
        }
        if (data.sandbox_output) {
          setSandboxRes({
            language:
              data.sandbox_language === "typescript" ? "typescript" : "python",
            execution_mode: "restored",
            syntax_valid: true,
            stdout: data.sandbox_output,
            stderr: "",
            exit_code: 0,
            defined_symbols: [],
          });
        }
        if (data.status === "in_progress" && data.assessment_started_at) {
          startedAtRef.current = new Date(
            data.assessment_started_at
          ).getTime();
          setQuestions(data.questions);
          try {
            const savedDraft = window.localStorage.getItem(draftStorageKey);
            if (savedDraft) {
              const parsed = JSON.parse(savedDraft) as Record<string, string>;
              const restored: Record<number, string> = {};
              for (const [k, v] of Object.entries(parsed)) {
                const numKey = Number(k);
                if (Number.isFinite(numKey) && typeof v === "string") {
                  restored[numKey] = v;
                }
              }
              if (Object.keys(restored).length > 0) {
                setAnswers(restored);
                answersRef.current = restored;
              }
            }
          } catch {
            // Ignore malformed or blocked localStorage draft
          }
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
  }, [applicationId, draftStorageKey]);

  const submitAssessment = useCallback(
    async (isAuto = false) => {
      if (submitting || submitResult) return;
      setSubmitting(true);
      setSubmitError(null);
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

        try {
          window.localStorage.removeItem(draftStorageKey);
        } catch {
          // Ignore storage errors
        }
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
        setSubmitError(msg);
        autoSubmittedRef.current = false;
        pushToast(msg, "error");
      } finally {
        setSubmitting(false);
      }
    },
    [
      applicationId,
      draftStorageKey,
      pushToast,
      questions,
      sandboxLang,
      submitResult,
      submitting,
    ]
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
    Math.round((lobby.time_limit_seconds || 720) / 60)
  );

  if (submitResult || lobby.status === "graded") {
    const finalScore = submitResult?.final_score ?? lobby.final_score ?? 0;
    const techScore =
      submitResult?.technical_score ?? lobby.technical_score ?? 0;
    const safeBookingUrl = sanitizeExternalUrl(
      submitResult?.auto_booking_url ?? null
    );

    return (
      <div className="mx-auto max-w-2xl rounded-lg border border-slate-200 bg-white p-8 space-y-6">
        <div className="flex items-start gap-3 border-b border-slate-200 pb-5">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-950">
              Technical verification complete
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {lobby.job_title} · {lobby.company_name}
            </p>
          </div>
        </div>

        <dl className="grid divide-y divide-slate-200 border-b border-slate-200 pb-6 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <div className="py-3 sm:pr-6">
            <dt className="text-xs text-slate-500">Live technical score (60%)</dt>
            <dd className="mt-2">
              <ScoreBadge score={techScore} />
            </dd>
          </div>
          <div className="py-3 sm:pl-6">
            <dt className="text-xs text-slate-500">Final composite score</dt>
            <dd className="mt-2">
              <ScoreBadge score={finalScore} />
            </dd>
          </div>
        </dl>

        {safeBookingUrl && (
          <div className="border-b border-slate-200 pb-6 space-y-3">
            <p className="text-sm font-semibold text-slate-950">
              Interview scheduling link available (Score &ge; 80)
            </p>
            <p className="text-sm text-slate-600">
              Your verification meets {lobby.company_name}&apos;s fast-track
              scheduling threshold. Final hiring decisions are made by their
              team after human review.
            </p>
            <a
              href={safeBookingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800"
            >
              <Calendar className="h-4 w-4" />
              Book final interview slot
            </a>
          </div>
        )}

        <p className="text-sm leading-relaxed text-slate-600">
          Your written solutions and advisory rubric feedback have been
          delivered to {lobby.company_name}&apos;s hiring team for human review.
        </p>
      </div>
    );
  }

  if (lobby.status === "pending") {
    return (
      <div className="mx-auto max-w-2xl rounded-lg border border-slate-200 bg-white p-8 space-y-6">
        <div className="border-b border-slate-200 pb-5">
          <p className="text-xs font-medium text-blue-700">
            Skill verification lobby
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-bold text-slate-950">
            Welcome, {lobby.candidate_name}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Role: <strong className="text-slate-900">{lobby.job_title}</strong>{" "}
            · {lobby.company_name}
          </p>
        </div>

        <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 sm:hidden">
          <Laptop className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <span>
            We recommend completing this {durationMinutes}-minute check on a
            desktop or laptop keyboard.
          </span>
        </div>

        <div className="space-y-2.5 text-sm text-slate-700">
          <p className="font-semibold text-slate-950">Session rules</p>
          <ul className="space-y-2 text-sm text-slate-600">
            <li>
              1. You have <strong>{durationMinutes} minutes</strong> to answer 3
              engineering scenarios tailored to your resume.
            </li>
            <li>
              2. The countdown is server-synced; draft answers are autosaved in
              this browser tab, and refreshing does not reset remaining time.
            </li>
            <li>
              3. Only tab-focus loss counts and large external paste counts
              (&gt;150 characters) are logged as contextual signals—never
              clipboard contents, webcam, or microphone. No automated rejection
              occurs; all signals are reviewed in context by humans.
            </li>
            <li>
              4. Use the optional Python or TypeScript scratchpad below to verify
              code snippets. Contact {lobby.company_name} if you need extra time
              or an accessibility accommodation before starting.
            </li>
          </ul>
        </div>

        <button
          type="button"
          onClick={() => void handleStart()}
          disabled={starting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
        >
          {starting && <Loader2 className="h-4 w-4 animate-spin" />}
          Begin {durationMinutes}-minute verification
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Sticky Proctored Bar */}
      <div className="sticky top-3 z-30 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white/95 px-5 py-3 shadow-sm backdrop-blur">
        <div>
          <p className="text-sm font-semibold text-slate-950">
            {lobby.job_title}
          </p>
          <p className="text-xs text-slate-500">
            {lobby.candidate_name} · {lobby.company_name}
          </p>
        </div>

        <div className="flex items-center gap-4">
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
            role="timer"
            aria-label={`Time remaining: ${formatClock(remainingSeconds)}`}
            aria-live={remainingSeconds <= 120 ? "polite" : "off"}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1 font-mono tabular-nums text-sm font-semibold ${
              remainingSeconds <= 120
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-slate-200 bg-slate-50 text-slate-950"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            {formatClock(remainingSeconds)}
          </div>
        </div>
      </div>

      {tabSwitches > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
          <span>
            Focus loss logged ({tabSwitches} event{tabSwitches === 1 ? "" : "s"}).
            Remain on this tab until you submit.
          </span>
        </div>
      )}

      <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
        {questions.map((q) => (
          <div key={q.id} className="p-6 space-y-3">
            <label
              htmlFor={`assessment-answer-${q.id}`}
              className="block space-y-2"
            >
              <span className="block font-mono tabular-nums text-xs font-medium text-blue-700">
                Scenario {q.id} of {questions.length}
              </span>
              <span className="block text-sm font-medium leading-relaxed text-slate-950">
                {q.question}
              </span>
            </label>
            <textarea
              id={`assessment-answer-${q.id}`}
              rows={5}
              value={answers[q.id] ?? ""}
              onPaste={handlePasteDetect}
              onChange={(e) =>
                setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
              }
              placeholder="Write your debugging steps, failure-mode tradeoffs, or concise implementation..."
              className="w-full rounded-md border border-slate-300 bg-slate-50/40 p-3.5 font-mono text-xs leading-relaxed text-slate-950 placeholder-slate-400 focus:border-blue-700 focus:bg-white focus:outline-none"
            />
          </div>
        ))}
      </div>

      <CodeSandboxEditor
        language={sandboxLang}
        code={sandboxCode}
        result={sandboxRes}
        running={runningCode}
        onLanguageChange={setSandboxLang}
        onCodeChange={setSandboxCode}
        onRun={() => void handleRunSandbox()}
      />

      {submitError && (
        <div
          role="alert"
          className="rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800"
        >
          {submitError} Your answers are still preserved above—please retry
          submission.
        </div>
      )}

      <button
        type="button"
        onClick={() => void submitAssessment(false)}
        disabled={submitting}
        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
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
