"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { UpgradeModal } from "@/components/ui/UpgradeModal";
import { WorkspaceAuthNotice } from "@/components/ui/WorkspaceAuthNotice";
import { ApiError, apiRequest } from "@/lib/api";
import type { BillingStatus, EmployerJob, JobPolishResult } from "@/lib/types";

export default function CreateJobPage() {
  const router = useRouter();
  const { pushToast } = useToast();

  const [title, setTitle] = useState("");
  const [department, setDepartment] = useState("Engineering");
  const [experienceLevel, setExperienceLevel] = useState("Mid-Senior");
  const [location, setLocation] = useState("Remote (Global / Dhaka Overlap)");
  const [salaryRange, setSalaryRange] = useState("");
  const [employmentType, setEmploymentType] = useState("Full-time");
  const [calendlyUrl, setCalendlyUrl] = useState("");
  const [skillsInput, setSkillsInput] = useState("");
  const [roughBullets, setRoughBullets] = useState("");
  const [description, setDescription] = useState("");
  const [passThreshold, setPassThreshold] = useState(70);
  const [assessmentMinutes, setAssessmentMinutes] = useState(12);

  const [polishing, setPolishing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<BillingStatus>("/api/v1/billing/status", { auth: true })
      .then(() => {
        if (active) setAuthenticated(true);
      })
      .catch(() => {
        if (active) setAuthenticated(false);
      })
      .finally(() => {
        if (active) setCheckingAuth(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function parseSkills(raw: string): string[] {
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async function handleAIPolish() {
    if (!title.trim() || roughBullets.trim().length < 10) {
      pushToast(
        "Enter a job title and at least 10 characters of rough notes first.",
        "error"
      );
      return;
    }

    setPolishing(true);
    try {
      const res = await apiRequest<JobPolishResult>("/api/v1/jobs/polish", {
        method: "POST",
        auth: true,
        body: JSON.stringify({
          title: title.trim(),
          experience_level: experienceLevel,
          required_skills: parseSkills(skillsInput),
          rough_bullets: roughBullets.trim(),
        }),
      });
      setDescription(res.polished_description);
      if (res.suggested_skills.length > 0 && !skillsInput.trim()) {
        setSkillsInput(res.suggested_skills.join(", "));
      }
      pushToast(
        `Job description drafted in ${(res.ai_latency_ms / 1000).toFixed(1)}s.`,
        "success"
      );
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Drafting description failed.",
        "error"
      );
    } finally {
      setPolishing(false);
    }
  }

  async function handlePublish(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const skills = parseSkills(skillsInput);
    if (skills.length === 0) {
      pushToast("Add at least one required skill.", "error");
      return;
    }

    setPublishing(true);
    try {
      const created = await apiRequest<EmployerJob>("/api/v1/jobs", {
        method: "POST",
        auth: true,
        body: JSON.stringify({
          title: title.trim(),
          department: department.trim(),
          experience_level: experienceLevel.trim(),
          location: location.trim(),
          salary_range: salaryRange.trim() || null,
          employment_type: employmentType,
          calendly_url: calendlyUrl.trim() || null,
          description: description.trim(),
          required_skills: skills,
          pass_threshold: passThreshold,
          assessment_minutes: assessmentMinutes,
        }),
      });
      pushToast("Role published with semantic vector target.", "success");
      router.push(`/dashboard/jobs/${created.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 402) {
        setUpgradeReason(err.detail);
      } else {
        pushToast(
          err instanceof ApiError ? err.detail : "Could not publish job.",
          "error"
        );
      }
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {checkingAuth ? (
        <Skeleton className="h-64 w-full" />
      ) : !authenticated ? (
        <WorkspaceAuthNotice message="Sign in as an employer to publish new hiring pipelines." />
      ) : (
        <div className="rounded-lg border border-hairline bg-surface p-8">
          <div className="border-b border-hairline pb-5">
            <h1 className="font-display text-2xl font-bold text-ink">
              Create job pipeline
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Publishing generates a 768-dimension semantic vector target and
              opens a shareable candidate application link.
            </p>
          </div>

          <form
            onSubmit={(e) => void handlePublish(e)}
            className="mt-6 space-y-5"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  Job title
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Senior Backend & AI Engineer"
                  className="mt-1.5 w-full rounded-md border border-hairline-strong bg-surface px-3.5 py-2 text-sm text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  Department
                </label>
                <input
                  required
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-hairline-strong bg-surface px-3.5 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  Experience level
                </label>
                <select
                  value={experienceLevel}
                  onChange={(e) => setExperienceLevel(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-hairline-strong bg-surface px-3.5 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                >
                  <option>Junior</option>
                  <option>Mid-Senior</option>
                  <option>Senior</option>
                  <option>Staff / Principal</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  Location / remote
                </label>
                <input
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-hairline-strong bg-surface px-3.5 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  Salary range (optional)
                </label>
                <input
                  value={salaryRange}
                  onChange={(e) => setSalaryRange(e.target.value)}
                  placeholder="$70k - $110k"
                  className="mt-1.5 w-full rounded-md border border-hairline-strong bg-surface px-3.5 py-2 text-sm text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  Required skills (comma separated)
                </label>
                <input
                  required
                  value={skillsInput}
                  onChange={(e) => setSkillsInput(e.target.value)}
                  placeholder="Python, FastAPI, PostgreSQL, pgvector, Docker"
                  className="mt-1.5 w-full rounded-md border border-hairline-strong bg-surface px-3.5 py-2 text-sm text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary">
                  Employment type
                </label>
                <select
                  value={employmentType}
                  onChange={(e) => setEmploymentType(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-hairline-strong bg-surface px-3.5 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                >
                  <option>Full-time</option>
                  <option>Contract</option>
                  <option>Part-time</option>
                </select>
              </div>
            </div>

            {/* Enterprise Gate & Assessment Timing Configuration */}
            <div className="grid gap-4 rounded-md border border-hairline bg-surface-subtle/60 p-4 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
                  <label htmlFor="new-pass-threshold">
                    Resume qualification gate
                  </label>
                  <span className="font-mono tabular-nums font-semibold text-ink">
                    {passThreshold} / 100
                  </span>
                </div>
                <input
                  id="new-pass-threshold"
                  type="range"
                  min={50}
                  max={90}
                  step={5}
                  value={passThreshold}
                  onChange={(e) => setPassThreshold(Number(e.target.value))}
                  className="mt-2 w-full accent-brand"
                />
                <p className="mt-1 text-[11px] text-ink-muted">
                  Candidates scoring &ge; {passThreshold} advance directly to the
                  live verification challenge.
                </p>
              </div>
              <div>
                <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
                  <label htmlFor="new-assess-minutes">
                    Timed verification duration
                  </label>
                  <span className="font-mono tabular-nums font-semibold text-ink">
                    {assessmentMinutes} min
                  </span>
                </div>
                <input
                  id="new-assess-minutes"
                  type="range"
                  min={5}
                  max={30}
                  step={1}
                  value={assessmentMinutes}
                  onChange={(e) => setAssessmentMinutes(Number(e.target.value))}
                  className="mt-2 w-full accent-brand"
                />
                <p className="mt-1 text-[11px] text-ink-muted">
                  Server-authoritative countdown window before auto-submission.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary">
                Auto-booking calendar URL (optional — sent when score &ge; 80)
              </label>
              <input
                type="url"
                value={calendlyUrl}
                onChange={(e) => setCalendlyUrl(e.target.value)}
                placeholder="https://calendly.com/your-team/technical-interview"
                className="mt-1.5 w-full rounded-md border border-hairline-strong bg-surface px-3.5 py-2 text-sm text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
              />
            </div>

            {/* Description Drafter */}
            <div className="space-y-2.5 border-t border-hairline pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium text-ink-secondary">
                  Rough role notes (optional — expand into full job description)
                </label>
                <button
                  type="button"
                  onClick={() => void handleAIPolish()}
                  disabled={polishing}
                  className="inline-flex items-center gap-1.5 rounded-md border border-hairline-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle disabled:opacity-60"
                >
                  {polishing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Draft description
                </button>
              </div>
              <textarea
                rows={3}
                value={roughBullets}
                onChange={(e) => setRoughBullets(e.target.value)}
                placeholder="- Scale async ingestion & pgvector matching&#10;- Own PostgreSQL RLS multi-tenant security&#10;- 3+ yrs Python & distributed backend experience"
                className="w-full rounded-md border border-hairline-strong bg-surface-subtle/50 p-3 text-xs text-ink placeholder-ink-muted focus:border-brand focus:bg-surface focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary">
                Full job description
              </label>
              <textarea
                required
                minLength={30}
                rows={8}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Write or draft the role overview, responsibilities, and engineering qualifications..."
                className="mt-1.5 w-full rounded-md border border-hairline-strong bg-surface p-3.5 text-sm text-ink placeholder-ink-muted focus:border-brand focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={publishing}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-brand px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
            >
              {publishing && <Loader2 className="h-4 w-4 animate-spin" />}
              {publishing ? "Publishing role..." : "Publish job pipeline"}
            </button>
          </form>
        </div>
      )}

      <UpgradeModal
        open={Boolean(upgradeReason)}
        onClose={() => setUpgradeReason(null)}
        reason={upgradeReason ?? ""}
      />
    </div>
  );
}
