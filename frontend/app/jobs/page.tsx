"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Briefcase, Search } from "lucide-react";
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
      const items = await apiRequest<PublicJob[]>(
        `/api/v1/public/jobs${suffix}`
      );
      setJobs(items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load open roles."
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
            err instanceof Error ? err.message : "Could not load open roles."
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
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Open engineering roles
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Upload a PDF or DOCX resume to receive instant alignment feedback and
            unlock the 12-minute technical verification.
          </p>
        </div>

        <Link
          href="/demo"
          className="text-sm font-medium text-brand hover:underline underline-offset-4 whitespace-nowrap shrink-0"
        >
          Inspect live demo
        </Link>
      </div>

      {/* Search & Location Filter */}
      <form
        onSubmit={handleSearch}
        className="grid gap-3 rounded-lg border border-hairline bg-surface p-3 sm:grid-cols-[1fr_220px_auto]"
      >
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by role, company, or skill..."
            className="w-full rounded-md border border-hairline bg-surface-subtle/70 py-2 pl-9 pr-3 text-sm text-ink placeholder-ink-muted focus:border-brand focus:bg-surface focus:outline-none"
          />
        </div>
        <input
          value={locationFilter}
          onChange={(e) => setLocationFilter(e.target.value)}
          placeholder="Location (e.g. Remote)"
          className="w-full rounded-md border border-hairline bg-surface-subtle/70 px-3 py-2 text-sm text-ink placeholder-ink-muted focus:border-brand focus:bg-surface focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-md bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-hover whitespace-nowrap shrink-0"
        >
          Filter roles
        </button>
      </form>

      {loading ? (
        <div className="divide-y divide-hairline rounded-lg border border-hairline bg-surface">
          {[1, 2, 3].map((i) => (
            <div key={i} className="space-y-3 p-6">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-5 w-72" />
              <Skeleton className="h-4 w-96" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          <p className="font-medium">{error}</p>
          <p className="mt-1 text-xs text-amber-800">
            Preview the seeded interactive workspace in{" "}
            <Link href="/demo" className="font-medium underline">
              /demo
            </Link>
            .
          </p>
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-lg border border-dashed border-hairline-strong bg-surface p-12 text-center">
          <Briefcase className="mx-auto h-8 w-8 text-ink-muted" />
          <h2 className="mt-4 font-display text-lg font-semibold text-ink">
            No matching active roles
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
            Clear your search filters, publish a role from the employer workspace,
            or inspect the interactive demo.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/demo"
              className="rounded-md bg-brand px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-brand-hover"
            >
              Open live demo
            </Link>
            <Link
              href="/signup"
              className="rounded-md border border-hairline-strong bg-surface px-4 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
            >
              Post a job
            </Link>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-hairline rounded-lg border border-hairline bg-surface">
          {jobs.map((job) => (
            <div
              key={job.id}
              className="flex flex-col justify-between gap-4 p-6 transition-colors hover:bg-surface-subtle/60 sm:flex-row sm:items-center"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  <span className="font-medium text-ink">
                    {job.company_name}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{job.location}</span>
                  <span aria-hidden="true">·</span>
                  <span>{job.experience_level}</span>
                </div>
                <h2 className="font-display text-lg font-semibold text-ink">
                  {job.title}
                </h2>
                <p className="text-xs text-ink-muted">
                  {job.required_skills.slice(0, 6).join(" · ")}
                </p>
              </div>

              <Link
                href={`/jobs/${job.id}`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-hairline-strong bg-surface px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-brand hover:text-brand whitespace-nowrap"
              >
                View &amp; apply
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
