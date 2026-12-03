"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import { useToast } from "@/components/ui/ToastProvider";
import { ApiError, apiRequest } from "@/lib/api";
import type { EmployerJob, JobPolishResult } from "@/lib/types";

interface JobBuilderModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (job: EmployerJob) => void;
  onPlanLimit?: (reason: string) => void;
}

export function JobBuilderModal({
  open,
  onClose,
  onCreated,
  onPlanLimit,
}: JobBuilderModalProps) {
  const { pushToast } = useToast();
  const [title, setTitle] = useState("");
  const [department, setDepartment] = useState("Engineering");
  const [experienceLevel, setExperienceLevel] = useState("Mid-Senior");
  const [location, setLocation] = useState("Remote");
  const [skillsInput, setSkillsInput] = useState("");
  const [roughBullets, setRoughBullets] = useState("");
  const [description, setDescription] = useState("");
  const [polishing, setPolishing] = useState(false);
  const [publishing, setPublishing] = useState(false);

  if (!open) {
    return null;
  }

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
        `Job description polished in ${(res.ai_latency_ms / 1000).toFixed(1)}s.`,
        "success"
      );
    } catch (err) {
      pushToast(
        err instanceof ApiError ? err.detail : "AI polish failed.",
        "error"
      );
    } finally {
      setPolishing(false);
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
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
          experience_level: experienceLevel,
          location: location.trim(),
          employment_type: "Full-time",
          description: description.trim(),
          required_skills: skills,
        }),
      });
      pushToast("Role published with semantic vector target.", "success");
      onCreated(created);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 402 && onPlanLimit) {
        onClose();
        onPlanLimit(err.detail);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-[2px]">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-950">
              Create hiring pipeline
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Generate a structured role spec and 768-dim semantic vector target.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close job builder"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Job title
              </label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Senior Backend Engineer"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Department
              </label>
              <input
                required
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Experience level
              </label>
              <select
                value={experienceLevel}
                onChange={(e) => setExperienceLevel(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 focus:border-blue-700 focus:outline-none"
              >
                <option>Junior</option>
                <option>Mid-Senior</option>
                <option>Senior</option>
                <option>Staff / Principal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Location
              </label>
              <input
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Required skills (comma separated)
            </label>
            <input
              required
              value={skillsInput}
              onChange={(e) => setSkillsInput(e.target.value)}
              placeholder="Python, FastAPI, PostgreSQL, pgvector"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700">
                Rough role notes
              </label>
              <button
                type="button"
                onClick={() => void handleAIPolish()}
                disabled={polishing}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                {polishing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-blue-700" />
                )}
                AI Polish Description
              </button>
            </div>
            <textarea
              rows={2}
              value={roughBullets}
              onChange={(e) => setRoughBullets(e.target.value)}
              placeholder="- Scale async FastAPI pipelines & pgvector search..."
              className="w-full rounded-md border border-slate-300 bg-slate-50/50 p-2.5 text-xs text-slate-950 focus:border-blue-700 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Full job description
            </label>
            <textarea
              required
              minLength={30}
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 p-3 text-sm text-slate-950 focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={publishing}
              className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {publishing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Publish role
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
