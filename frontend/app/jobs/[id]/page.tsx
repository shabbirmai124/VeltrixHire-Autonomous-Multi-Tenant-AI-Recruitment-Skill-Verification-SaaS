"use client";

import {
  Suspense,
  useEffect,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  MapPin,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { ScoreBadge } from "@/components/ui/ScoreBadge";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { ApiError, apiRequest } from "@/lib/api";
import type { ApplicationApplyResult, PublicJob } from "@/lib/types";

const MAX_BYTES = 5 * 1024 * 1024;

const PROCESSING_STEPS = [
  "Uploading encrypted PDF to private storage...",
  "Extracting career history via PyMuPDF...",
  "Computing 768-dim semantic vector match & Gemini rubric...",
];

function PublicJobApplyContent() {
  const params = useParams<{ id: string }>();
  const jobId = params.id;
  const { pushToast } = useToast();

  const [job, setJob] = useState<PublicJob | null>(null);
  const [loadingJob, setLoadingJob] = useState(true);
  const [jobError, setJobError] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<ApplicationApplyResult | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<PublicJob>(`/api/v1/public/jobs/${jobId}`)
      .then((data) => {
        if (active) setJob(data);
      })
      .catch((err) => {
        if (active) {
          setJobError(
            err instanceof Error ? err.message : "Job posting not found."
          );
        }
      })
      .finally(() => {
        if (active) setLoadingJob(false);
      });

    return () => {
      active = false;
    };
  }, [jobId]);

  useEffect(() => {
    if (!submitting) {
      return;
    }
    const timer = setInterval(() => {
      setStepIndex((prev) => (prev < PROCESSING_STEPS.length - 1 ? prev + 1 : prev));
    }, 1500);
    return () => clearInterval(timer);
  }, [submitting]);

  function handleSelectedFile(candidateFile: File | null) {
    setSubmitError(null);
    if (!candidateFile) return;

    const lower = candidateFile.name.toLowerCase();
    if (!lower.endsWith(".pdf") && !lower.endsWith(".docx")) {
      const msg = "Only PDF (.pdf) or Word (.docx) resumes are supported.";
      setSubmitError(msg);
      pushToast(msg, "error");
      return;
    }
    if (candidateFile.size > MAX_BYTES) {
      const msg = "Resume file must be 5MB or smaller.";
      setSubmitError(msg);
      pushToast(msg, "error");
      return;
    }
    setFile(candidateFile);
  }

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0] ?? null;
    handleSelectedFile(dropped);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitError(null);

    if (!file) {
      setSubmitError("Please upload your PDF resume.");
      return;
    }

    setStepIndex(0);
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("candidate_name", fullName.trim());
      formData.append("candidate_email", email.trim());
      formData.append("linkedin_github_url", linkedinUrl.trim());

      const response = await apiRequest<ApplicationApplyResult>(
        `/api/v1/jobs/${jobId}/apply`,
        {
          method: "POST",
          body: formData,
        }
      );

      setResult(response);
      pushToast(
        response.qualified_for_assessment
          ? "Skill verification unlocked!"
          : "Application received successfully.",
        "success"
      );
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.detail
          : "Could not process your resume right now.";
      setSubmitError(msg);
      pushToast(msg, "error");
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingJob) {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (jobError || !job) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center">
        <AlertCircle className="mx-auto h-10 w-10 text-amber-400" />
        <h1 className="mt-4 text-xl font-bold text-white">Role Unavailable</h1>
        <p className="mt-2 text-sm text-slate-400">
          {jobError ?? "This role is no longer open."}
        </p>
        <Link
          href="/jobs"
          className="mt-6 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
        >
          Browse Open Roles
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <Link
        href="/jobs"
        className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        All Open Roles
      </Link>

      {/* Role Overview */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-7 sm:p-9">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-indigo-300">
          <span>{job.company_name}</span>
          <span>•</span>
          <span>{job.department}</span>
          <span>•</span>
          <span>{job.employment_type}</span>
        </div>
        <h1 className="mt-2 text-2xl font-bold text-white sm:text-3xl">
          {job.title}
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="h-4 w-4" />
            {job.location}
          </span>
          <span>Level: {job.experience_level}</span>
          {job.salary_range && <span>Compensation: {job.salary_range}</span>}
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {job.required_skills.map((skill) => (
            <span
              key={skill}
              className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-medium text-slate-200"
            >
              {skill}
            </span>
          ))}
        </div>

        <div className="mt-6 border-t border-slate-800 pt-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">
            Role Description
          </h2>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-300">
            {job.description}
          </p>
        </div>
      </section>

      {/* Application Result or Upload Form */}
      {result ? (
        <section
          className={`rounded-2xl border p-8 ${
            result.qualified_for_assessment
              ? "border-emerald-500/40 bg-emerald-950/20"
              : "border-slate-800 bg-slate-900/60"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {result.qualified_for_assessment ? (
                <Sparkles className="h-7 w-7 text-emerald-400" />
              ) : (
                <CheckCircle2 className="h-7 w-7 text-indigo-400" />
              )}
              <div>
                <h2 className="text-xl font-bold text-white">
                  {result.qualified_for_assessment
                    ? "Unlocked: Live Skill Verification"
                    : "Application Received"}
                </h2>
                <p className="text-xs text-slate-300">
                  Evaluated in {(result.ai_latency_ms / 1000).toFixed(1)}s via
                  Gemini 2.5 Flash + pgvector
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Match Score:</span>
              <ScoreBadge score={result.match_score} />
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <p className="text-xs font-semibold text-emerald-300">
                Matched Strengths
              </p>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                {result.matched_strengths.map((s) => (
                  <li key={s}>• {s}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <p className="text-xs font-semibold text-amber-300">
                Identified Skill Gaps
              </p>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                {result.missing_gaps.map((g) => (
                  <li key={g}>• {g}</li>
                ))}
              </ul>
            </div>
          </div>

          {result.qualified_for_assessment && result.assessment_url ? (
            <div className="mt-6 rounded-xl border border-emerald-500/30 bg-slate-950/70 p-5 space-y-3">
              <p className="text-sm text-slate-200">
                Your profile cleared the 70+ skill alignment threshold! Complete your
                personalized <strong>12-minute technical verification</strong> (3
                scenario questions tailored to your resume) to finalize your ranking.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href={result.assessment_url}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
                >
                  Enter Skill Verification Lobby
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <span className="font-mono text-xs text-slate-400">
                  Save link: {result.assessment_url}
                </span>
              </div>
            </div>
          ) : (
            <p className="mt-6 text-sm text-slate-300">
              Thank you for applying, {result.candidate_name}. Your parsed profile
              has been saved to {job.company_name}&apos;s applicant pool for review.
            </p>
          )}
        </section>
      ) : (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-7 sm:p-9">
          <h2 className="text-xl font-bold text-white">Apply Now</h2>
          <p className="mt-1 text-sm text-slate-400">
            No account needed. Upload a text-selectable PDF or DOCX resume (max 5MB).
          </p>

          {submitError && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{submitError}</span>
            </div>
          )}

          {submitting ? (
            <div className="mt-6 rounded-xl border border-indigo-500/30 bg-slate-950/70 p-6 space-y-3">
              <p className="text-sm font-semibold text-white">
                Running Autonomous AI Screening...
              </p>
              {PROCESSING_STEPS.map((label, idx) => {
                const done = idx < stepIndex;
                const current = idx === stepIndex;
                return (
                  <div
                    key={label}
                    className="flex items-center gap-3 text-sm text-slate-300"
                  >
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    ) : current ? (
                      <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                    ) : (
                      <span className="h-4 w-4 rounded-full border border-slate-700" />
                    )}
                    <span className={done ? "text-emerald-300" : ""}>{label}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wide text-slate-300">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Arif Hasan"
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wide text-slate-300">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="arif@example.com"
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wide text-slate-300">
                  GitHub or LinkedIn URL (Optional)
                </label>
                <input
                  type="url"
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                  placeholder="https://github.com/username"
                  className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wide text-slate-300">
                  Resume PDF or DOCX (Max 5MB)
                </label>
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  className={`mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
                    dragActive
                      ? "border-indigo-500 bg-indigo-500/10"
                      : "border-slate-700 bg-slate-950/60 hover:border-slate-600"
                  }`}
                >
                  <input
                    type="file"
                    accept="application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                    onChange={(e) => handleSelectedFile(e.target.files?.[0] ?? null)}
                  />
                  {file ? (
                    <div className="flex items-center gap-2.5 text-sm text-emerald-300">
                      <FileText className="h-5 w-5" />
                      <span>
                        {file.name} ({(file.size / 1024).toFixed(0)} KB)
                      </span>
                    </div>
                  ) : (
                    <>
                      <UploadCloud className="h-8 w-8 text-indigo-400" />
                      <p className="mt-2 text-sm font-medium text-slate-200">
                        Drag &amp; drop your PDF or DOCX resume here, or click to browse
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Text-selectable PDF or DOCX · Encrypted private storage
                      </p>
                    </>
                  )}
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
              >
                Submit Application &amp; Run AI Screening
              </button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}

export default function PublicJobApplyPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl space-y-6">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-44 w-full" />
        </div>
      }
    >
      <PublicJobApplyContent />
    </Suspense>
  );
}

