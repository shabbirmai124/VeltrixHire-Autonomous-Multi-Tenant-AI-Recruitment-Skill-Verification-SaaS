"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { SlideOverDrawer } from "@/components/ui/SlideOverDrawer";
import { useToast } from "@/components/ui/ToastProvider";
import { ApiError, apiRequest } from "@/lib/api";
import type { EmployerJob } from "@/lib/types";

interface JobEditDrawerProps {
  job: EmployerJob | null;
  onClose: () => void;
  onUpdated: (updated: EmployerJob) => void;
  onDeleted?: (jobId: string) => void;
}

export function JobEditDrawer({
  job,
  onClose,
  onUpdated,
  onDeleted,
}: JobEditDrawerProps) {
  if (!job) {
    return null;
  }

  return (
    <JobEditDrawerForm
      key={job.id}
      job={job}
      onClose={onClose}
      onUpdated={onUpdated}
      onDeleted={onDeleted}
    />
  );
}

function JobEditDrawerForm({
  job,
  onClose,
  onUpdated,
  onDeleted,
}: {
  job: EmployerJob;
  onClose: () => void;
  onUpdated: (updated: EmployerJob) => void;
  onDeleted?: (jobId: string) => void;
}) {
  const { pushToast } = useToast();

  const [title, setTitle] = useState(job.title);
  const [department, setDepartment] = useState(job.department);
  const [experienceLevel, setExperienceLevel] = useState(job.experience_level);
  const [location, setLocation] = useState(job.location);
  const [salaryRange, setSalaryRange] = useState(job.salary_range ?? "");
  const [employmentType, setEmploymentType] = useState(job.employment_type);
  const [calendlyUrl, setCalendlyUrl] = useState(job.calendly_url ?? "");
  const [skillsInput, setSkillsInput] = useState(job.required_skills.join(", "));
  const [description, setDescription] = useState(job.description);
  const [passThreshold, setPassThreshold] = useState(job.pass_threshold ?? 70);
  const [assessmentMinutes, setAssessmentMinutes] = useState(
    job.assessment_minutes ?? 12
  );
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const skills = skillsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (skills.length === 0) {
      pushToast("Provide at least one required skill.", "error");
      return;
    }

    setSaving(true);
    try {
      const updated = await apiRequest<EmployerJob>(`/api/v1/jobs/${job.id}`, {
        method: "PATCH",
        auth: true,
        body: JSON.stringify({
          title: title.trim(),
          department: department.trim(),
          experience_level: experienceLevel.trim(),
          location: location.trim(),
          salary_range: salaryRange.trim() || null,
          employment_type: employmentType.trim(),
          calendly_url: calendlyUrl.trim() || null,
          required_skills: skills,
          description: description.trim(),
          pass_threshold: passThreshold,
          assessment_minutes: assessmentMinutes,
        }),
      });
      onUpdated(updated);
      pushToast("Role configuration and semantic vector updated.", "success");
      onClose();
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Could not update role.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!job) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/v1/jobs/${job.id}`, {
        method: "DELETE",
        auth: true,
      });
      pushToast(`Archived and deleted ${job.title}.`, "success");
      onDeleted?.(job.id);
      onClose();
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "Could not delete role.",
        "error"
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <SlideOverDrawer
      open={Boolean(job)}
      onClose={onClose}
      title={`Configure: ${job.title}`}
      subtitle={`${job.company_name} · ${job.applicant_count} applicant(s)`}
    >
      <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-ink-secondary">
              Job title
            </label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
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
              className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-ink-secondary">
              Level
            </label>
            <select
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value)}
              className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            >
              <option>Junior</option>
              <option>Mid-Senior</option>
              <option>Senior</option>
              <option>Staff / Principal</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary">
              Location
            </label>
            <input
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary">
              Type
            </label>
            <select
              value={employmentType}
              onChange={(e) => setEmploymentType(e.target.value)}
              className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            >
              <option>Full-time</option>
              <option>Contract</option>
              <option>Part-time</option>
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-ink-secondary">
              Compensation range (optional)
            </label>
            <input
              value={salaryRange}
              onChange={(e) => setSalaryRange(e.target.value)}
              placeholder="$90k - $130k"
              className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary">
              Auto-booking calendar URL (score &ge; 80)
            </label>
            <input
              type="url"
              value={calendlyUrl}
              onChange={(e) => setCalendlyUrl(e.target.value)}
              placeholder="https://calendly.com/team/interview"
              className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
            />
          </div>
        </div>

        <div className="grid gap-4 rounded-md border border-hairline bg-surface-subtle/60 p-4 sm:grid-cols-2">
          <div>
            <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
              <label htmlFor="edit-pass-threshold">Resume pass gate</label>
              <span className="font-mono tabular-nums font-semibold text-ink">
                {passThreshold} / 100
              </span>
            </div>
            <input
              id="edit-pass-threshold"
              type="range"
              min={50}
              max={90}
              step={5}
              value={passThreshold}
              onChange={(e) => setPassThreshold(Number(e.target.value))}
              className="mt-2 w-full accent-brand"
            />
            <p className="mt-1 text-[11px] text-ink-muted">
              Minimum hybrid score required to unlock timed verification.
            </p>
          </div>
          <div>
            <div className="flex items-center justify-between text-xs font-medium text-ink-secondary">
              <label htmlFor="edit-assess-minutes">Verification window</label>
              <span className="font-mono tabular-nums font-semibold text-ink">
                {assessmentMinutes} min
              </span>
            </div>
            <input
              id="edit-assess-minutes"
              type="range"
              min={5}
              max={30}
              step={1}
              value={assessmentMinutes}
              onChange={(e) => setAssessmentMinutes(Number(e.target.value))}
              className="mt-2 w-full accent-brand"
            />
            <p className="mt-1 text-[11px] text-ink-muted">
              Server-enforced countdown timer for new candidates.
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-ink-secondary">
            Required technical skills (comma separated)
          </label>
          <input
            required
            value={skillsInput}
            onChange={(e) => setSkillsInput(e.target.value)}
            className="mt-1 w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-ink-secondary">
            Job description
          </label>
          <textarea
            required
            minLength={30}
            rows={7}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 w-full rounded-md border border-hairline-strong bg-surface p-3 text-sm text-ink focus:border-brand focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-danger-line bg-danger-tint px-3 py-2 text-xs font-medium text-danger hover:bg-danger-tint"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete pipeline
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="inline-flex items-center gap-1.5 rounded-md bg-danger px-3 py-2 text-xs font-medium text-on-brand hover:bg-danger/85 disabled:opacity-60"
              >
                {deleting ? "Deleting..." : "Confirm delete"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-md border border-hairline px-2.5 py-2 text-xs text-ink-secondary hover:bg-surface-subtle"
              >
                Cancel
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-hairline bg-surface px-4 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-subtle"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-md bg-brand px-4 py-2 text-xs font-medium text-on-brand hover:bg-brand-hover disabled:opacity-60"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save changes
            </button>
          </div>
        </div>
      </form>
    </SlideOverDrawer>
  );
}
