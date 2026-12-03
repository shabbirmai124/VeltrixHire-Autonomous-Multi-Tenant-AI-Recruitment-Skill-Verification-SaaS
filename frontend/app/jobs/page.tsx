"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Briefcase, MapPin, Play, Search } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiRequest } from "@/lib/api";
import type { PublicJob } from "@/lib/types";

export default function JobsPage() {
  const [jobs, setJobs] = useState<PublicJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [locationFilter, setLocationFilter] = useState("");

  const fetchFiltered = useCallback(async (q: string, loc: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (loc.trim()) params.set("location", loc.trim());
      const suffix = params.toString() ? `?${params.toString()}` : "";
      const items = await apiRequest<PublicJob[]>(`/api/v1/public/jobs${suffix}`);
      setJobs(items);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load open roles from backend."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<PublicJob[]>("/api/v1/public/jobs")
      .then((items) => {
        if (active) setJobs(items);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load open roles from backend."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  function handleSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void fetchFiltered(query, locationFilter);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">
            Open Skill-Verified Roles
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Upload your PDF or DOCX resume to get instant AI alignment feedback
            and unlock a 12-minute technical verification.
          </p>
        </div>

        <Link
          href="/demo"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
        >
          <Play className="h-3.5 w-3.5 text-indigo-400" />
          Inspect Live Demo
        </Link>
      </div>

      {/* Search & Location Filter */}
      <form
        onSubmit={handleSearch}
        className="grid gap-3 rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:grid-cols-[1fr_220px_auto]"
      >
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by role, company, or skill (e.g. FastAPI, Next.js)..."
            className="w-full rounded-lg border border-slate-800 bg-slate-950 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <input
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          placeholder="Location (e.g. Remote, Dhaka)"
          className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          Filter Roles
        </button>
      </form>

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 space-y-3"
            >
              <Skeleton className="h-5 w-56" />
              <Skeleton className="h-4 w-80" />
              <Skeleton className="h-12 w-full" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 space-y-3">
          <p className="text-sm font-medium text-amber-300">{error}</p>
          <p className="text-xs text-slate-400">
            Make sure FastAPI is running and Supabase credentials are configured in{" "}
            <code className="font-mono">backend/.env</code>, or preview the offline
            interactive workspace in{" "}
            <Link href="/demo" className="text-indigo-400 underline">
              /demo
            </Link>
            .
          </p>
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-10 text-center">
          <Briefcase className="mx-auto h-9 w-9 text-slate-500" />
          <h2 className="mt-4 text-lg font-semibold text-white">
            No matching active roles found
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
            Clear your search filters, publish a role from the Employer Workspace,
            or explore our pre-seeded interactive demo.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/demo"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Open Live Demo
            </Link>
            <Link
              href="/signup"
              className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              Post a Job as Employer
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid gap-4">
          {jobs.map((job) => (
            <div
              key={job.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/50 p-6 sm:flex-row sm:items-center"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-semibold text-indigo-300">
                    {job.company_name}
                  </span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {job.location}
                  </span>
                  <span>•</span>
                  <span>{job.experience_level}</span>
                </div>
                <h2 className="text-lg font-bold text-white">{job.title}</h2>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {job.required_skills.slice(0, 6).map((skill) => (
                    <span
                      key={skill}
                      className="rounded-md border border-slate-800 bg-slate-950 px-2.5 py-0.5 text-xs text-slate-300"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>

              <Link
                href={`/jobs/${job.id}`}
                className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
              >
                View &amp; Apply
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
