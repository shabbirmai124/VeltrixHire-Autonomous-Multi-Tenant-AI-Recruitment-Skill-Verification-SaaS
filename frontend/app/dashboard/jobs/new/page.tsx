"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Sparkles } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { UpgradeModal } from "@/components/ui/UpgradeModal";
import { ApiError, apiRequest } from "@/lib/api";
import type { EmployerJob, JobPolishResult } from "@/lib/types";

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

  const [polishing, setPolishing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<string | null>(null);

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
        `Job description written by Gemini in ${(res.ai_latency_ms / 1000).toFixed(1)}s.`,
        "success"
      );
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "AI Write Description failed.",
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
        }),
      });
      pushToast(
        "Role published with 768-dim pgvector embedding!",
        "success"
      );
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
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Workspace
      </Link>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8">
        <h1 className="text-2xl font-bold text-white">Create New Job Pipeline</h1>
        <p className="mt-1 text-sm text-slate-400">
          Publishing generates a 768-dimension Gemini embedding and opens a public
          candidate apply link.
        </p>

        <form onSubmit={(e) => void handlePublish(e)} className="mt-6 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium uppercase tracking-wide text-slate-300">
                Job Title
              </label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Senior Backend & AI Engineer"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium uppercase tracking-wide text-slate-300">
                Department
              </label>
              <input
                required
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium uppercase tracking-wide text-slate-300">
                Experience Level
              </label>
              <select
                value={experienceLevel}
                onChange={(e) => setExperienceLevel(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                <option>Junior</option>
                <option>Mid-Senior</option>
                <option>Senior</option>
                <option>Staff / Principal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium uppercase tracking-wide text-slate-300">
                Location / Remote
              </label>
              <input
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium uppercase tracking-wide text-slate-300">
                Salary Range (Optional)
              </label>
              <input
                value={salaryRange}
                onChange={(e) => setSalaryRange(e.target.value)}
                placeholder="$70k - $110k"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium uppercase tracking-wide text-slate-300">
                Required Skills (Comma Separated)
              </label>
              <input
                required
                value={skillsInput}
                onChange={(e) => setSkillsInput(e.target.value)}
                placeholder="Python, FastAPI, PostgreSQL, pgvector, Docker"
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium uppercase tracking-wide text-slate-300">
                Employment Type
              </label>
              <select
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                <option>Full-time</option>
                <option>Contract</option>
                <option>Part-time</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wide text-slate-300">
              Auto-Booking Calendar URL (Optional — Sent Automatically If Final Score &ge; 80)
            </label>
            <input
              type="url"
              value={calendlyUrl}
              onChange={(e) => setCalendlyUrl(e.target.value)}
              placeholder="https://calendly.com/your-team/technical-interview"
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {/* AI Write Description Assistant */}
          <div className="rounded-xl border border-indigo-500/25 bg-indigo-950/15 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-indigo-300">
                Rough Notes (Optional — Let Gemini Expand Into Full JD)
              </label>
              <button
                type="button"
                onClick={() => void handleAIPolish()}
                disabled={polishing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                {polishing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                AI Write Description
              </button>
            </div>
            <textarea
              rows={3}
              value={roughBullets}
              onChange={(e) => setRoughBullets(e.target.value)}
              placeholder="- Scale async FastAPI ingestion & pgvector matching&#10;- Own PostgreSQL RLS multi-tenant security&#10;- 3+ yrs Python & production LLM experience"
              className="w-full rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-slate-200 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wide text-slate-300">
              Full Job Description
            </label>
            <textarea
              required
              minLength={30}
              rows={8}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Write or AI-generate the role overview, responsibilities, and must-have engineering qualifications..."
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 p-3.5 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={publishing}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            {publishing && <Loader2 className="h-4 w-4 animate-spin" />}
            {publishing
              ? "Generating 768-dim Vector & Publishing..."
              : "Publish Job & Generate Vector Embedding"}
          </button>
        </form>
      </div>

      <UpgradeModal
        open={Boolean(upgradeReason)}
        onClose={() => setUpgradeReason(null)}
        reason={upgradeReason ?? ""}
      />
    </div>
  );
}
