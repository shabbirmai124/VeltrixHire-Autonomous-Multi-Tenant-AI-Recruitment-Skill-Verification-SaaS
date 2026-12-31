"use client";

import {
  Suspense,
  useEffect,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import { SaveRoleButton, useSavedRoles } from "@/components/SavedRoles";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  UploadCloud,
} from "lucide-react";
import { ScoreBadge } from "@/components/ui/ScoreBadge";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { ApiError, apiRequest } from "@/lib/api";
import { sanitizeExternalUrl } from "@/lib/url";
import type { ApplicationApplyResult, PublicJob } from "@/lib/types";

const MAX_BYTES = 5 * 1024 * 1024;

const PROCESSING_STEPS = [
  "Uploading resume to private encrypted storage...",
  "Extracting career history and project evidence...",
  "Computing semantic vector alignment and technical rubric...",
];

function PublicJobApplyContent() {
  const params = useParams<{ id: string }>();
  const jobId = params.id;
  const { ids, toggle } = useSavedRoles();
  const { pushToast } = useToast();

  const [job, setJob] = useState<PublicJob | null>(null);
  const [loadingJob, setLoadingJob] = useState(true);
  const [jobError, setJobError] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);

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
    if (!submitting) return;
    const timer = setInterval(() => {
      setStepIndex((prev) =>
        prev < PROCESSING_STEPS.length - 1 ? prev + 1 : prev
      );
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
      setSubmitError("Please upload your PDF or DOCX resume.");
      return;
    }

    if (!consentAccepted) {
      setSubmitError(
        "Please acknowledge the AI-assisted screening notice and Privacy Policy before submitting."
      );
      return;
    }

    const trimmedProfileUrl = linkedinUrl.trim();
    if (trimmedProfileUrl && !sanitizeExternalUrl(trimmedProfileUrl)) {
      setSubmitError(
        "Profile URL must be a valid http:// or https:// web address."
      );
      return;
    }

    setStepIndex(0);
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("candidate_name", fullName.trim());
      formData.append("candidate_email", email.trim());
      formData.append("linkedin_github_url", trimmedProfileUrl);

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
          ? "Skill verification unlocked."
          : "Application received.",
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
        <Skeleton className="h-6 w-36" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (jobError || !job) {
    return (
      <div className="mx-auto max-w-xl rounded-lg border border-slate-200 bg-white p-8 text-center">
        <AlertCircle className="mx-auto h-8 w-8 text-amber-600" />
        <h1 className="mt-4 font-display text-xl font-semibold text-slate-950">
          Role unavailable
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {jobError ?? "This role is no longer open."}
        </p>
        <Link
          href="/jobs"
          className="mt-6 inline-flex items-center rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
        >
          Browse open roles
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div className="flex items-center justify-between">
        <Link href="/jobs" className="flex items-center gap-2 text-sm text-slate-600 hover:text-brand">
          <ArrowLeft size={16} /> All roles
        </Link>
        <SaveRoleButton title={job.title} saved={ids.includes(job.id)} onClick={() => toggle(job.id)} />
      </div>

      {/* Role Overview */}
      <section className="rounded-lg border border-slate-200 bg-white p-7 sm:p-9">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
          <span className="text-blue-700">{job.company_name}</span>
          <span aria-hidden="true">·</span>
          <span>{job.department}</span>
          <span aria-hidden="true">·</span>
          <span>{job.employment_type}</span>
          <span aria-hidden="true">·</span>
          <span>{job.location}</span>
        </div>

        <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
          {job.title}
        </h1>

        <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-slate-600">
          <span>Level: {job.experience_level}</span>
          {job.salary_range && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-800">
                {job.salary_range}
              </span>
            </>
          )}
        </div>

        <p className="mt-4 text-xs font-medium text-slate-600">
          Required skills: {job.required_skills.join(" · ")}
        </p>

        <div className="mt-6 border-t border-slate-200 pt-6">
          <h2 className="text-sm font-semibold text-slate-950">
            Role description
          </h2>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-600">
            {job.description}
          </p>
        </div>
      </section>

      {/* Application Result or Upload Form */}
      {result ? (
        <section className="rounded-lg border border-slate-200 bg-white p-7 sm:p-9 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <h2 className="font-display text-xl font-bold text-slate-950">
                {result.qualified_for_assessment
                  ? "Unlocked: Live Technical Verification"
                  : "Application Received"}
              </h2>
              <p className="mt-1 font-mono tabular-nums text-xs text-slate-500">
                Evaluated in {(result.ai_latency_ms / 1000).toFixed(1)}s
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">
                Match score:
              </span>
              <ScoreBadge score={result.match_score} />
            </div>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <p className="text-xs font-semibold text-emerald-700">
                Matched strengths
              </p>
              <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
                {result.matched_strengths.map((s) => (
                  <li key={s}>· {s}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-xs font-semibold text-amber-700">
                Identified gaps
              </p>
              <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
                {result.missing_gaps.map((g) => (
                  <li key={g}>· {g}</li>
                ))}
              </ul>
            </div>
          </div>

          {result.qualified_for_assessment && result.assessment_url ? (
            <div className="border-t border-slate-200 pt-6 space-y-4">
              <p className="text-sm leading-relaxed text-slate-700">
                Your profile cleared the {job.pass_threshold ?? 70}+ alignment
                threshold. Complete your personalized{" "}
                <strong>
                  {job.assessment_minutes ?? 12}-minute technical verification
                </strong>{" "}
                (3 scenarios tailored to your resume) to finalize your ranking.
              </p>
              <div className="flex flex-wrap items-center gap-4">
                <Link
                  href={result.assessment_url}
                  className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
                >
                  Enter verification room
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <span className="font-mono text-xs text-slate-500">
                  Direct link: {result.assessment_url}
                </span>
              </div>
            </div>
          ) : (
            <p className="border-t border-slate-200 pt-5 text-sm text-slate-600">
              Thank you for applying, {result.candidate_name}. Your parsed profile
              has been saved to {job.company_name}&apos;s applicant pool for review.
            </p>
          )}
        </section>
      ) : (
        <section className="rounded-lg border border-slate-200 bg-white p-7 sm:p-9">
          <h2 className="font-display text-xl font-semibold text-slate-950">
            Apply for this role
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            No account required. Upload a text-selectable PDF or DOCX resume (max 5MB).
          </p>

          {submitError && (
            <div className="mt-5 flex items-start gap-2.5 rounded-md border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{submitError}</span>
            </div>
          )}

          {submitting ? (
            <div className="mt-6 border-t border-slate-200 pt-6 space-y-3">
              <p className="text-sm font-semibold text-slate-950">
                Evaluating your resume...
              </p>
              {PROCESSING_STEPS.map((label, idx) => {
                const done = idx < stepIndex;
                const current = idx === stepIndex;
                return (
                  <div
                    key={label}
                    className="flex items-center gap-3 text-sm text-slate-600"
                  >
                    {done ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    ) : current ? (
                      <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
                    ) : (
                      <span className="h-4 w-4 rounded-full border border-slate-300" />
                    )}
                    <span className={done ? "text-emerald-800 font-medium" : ""}>
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="mt-6 space-y-5"
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Full name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Arif Hasan"
                    className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-950 placeholder-slate-400 focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Email address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="arif@example.com"
                    className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-950 placeholder-slate-400 focus:border-blue-700 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  GitHub or LinkedIn URL (optional)
                </label>
                <input
                  type="url"
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                  placeholder="https://github.com/username"
                  className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-950 placeholder-slate-400 focus:border-blue-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Resume PDF or DOCX (max 5MB)
                </label>
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  className={`mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-md border border-dashed p-6 text-center transition-colors ${
                    dragActive
                      ? "border-blue-700 bg-blue-50/50"
                      : "border-slate-300 bg-slate-50 hover:border-slate-400"
                  }`}
                >
                  <input
                    type="file"
                    accept="application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                    onChange={(e) =>
                      handleSelectedFile(e.target.files?.[0] ?? null)
                    }
                  />
                  {file ? (
                    <div className="flex items-center gap-2.5 text-sm font-medium text-emerald-800">
                      <FileText className="h-5 w-5" />
                      <span>
                        {file.name} ({(file.size / 1024).toFixed(0)} KB)
                      </span>
                    </div>
                  ) : (
                    <>
                      <UploadCloud className="h-7 w-7 text-slate-400" />
                      <p className="mt-2 text-sm font-medium text-slate-800">
                        Drag and drop your PDF or DOCX resume, or click to browse
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Text-selectable PDF or DOCX · Encrypted private storage
                      </p>
                    </>
                  )}
                </label>
              </div>

              <div className="rounded-md border border-slate-200 bg-slate-50/80 p-3.5">
                <label className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={consentAccepted}
                    onChange={(e) => setConsentAccepted(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                  />
                  <span>
                    I consent to {job.company_name} evaluating my resume and
                    optional{" "}
                    <strong>
                      {job.assessment_minutes ?? 12}-minute technical
                      verification
                    </strong>{" "}
                    (which logs tab-focus changes and large text pastes for
                    integrity verification, with final hiring decisions reviewed
                    by humans) under the{" "}
                    <Link
                      href="/privacy"
                      className="font-medium text-blue-700 underline underline-offset-2"
                    >
                      Privacy Policy
                    </Link>{" "}
                    and{" "}
                    <Link
                      href="/terms"
                      className="font-medium text-blue-700 underline underline-offset-2"
                    >
                      Terms of Service
                    </Link>
                    .
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center rounded-md bg-blue-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
              >
                Submit application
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
