"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Bookmark, Building2, MapPin, Search, Timer } from "lucide-react";
import { Skeleton } from "@/components/ui/Skeleton";
import { SaveRoleButton, useSavedRoles } from "@/components/SavedRoles";
import { apiRequest } from "@/lib/api";
import { searchJobs } from "@/lib/job-search";
import type { PublicJob } from "@/lib/types";

export default function JobsPage() {
  const [jobs, setJobs] = useState<PublicJob[] | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [level, setLevel] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const { ids, toggle } = useSavedRoles();

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<PublicJob[]>("/api/v1/public/jobs", { signal: controller.signal })
      .then(setJobs)
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);

  const filtered = searchJobs(jobs ?? [], query, location, level, savedOnly ? ids : undefined);
  const savedCount = jobs?.filter((job) => ids.includes(job.id)).length ?? 0;
  const field = "w-full rounded-lg border border-slate-300 bg-white py-3 pr-3 text-sm";
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Open engineering roles</h1>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
        <label className="relative">
          <Search className="absolute top-3.5 left-3 text-slate-500" size={17} />
          <input type="search" aria-label="Search roles" placeholder="Role, company or skill" value={query} onChange={e => setQuery(e.target.value)} className={field+" pl-10"} />
        </label>
        <label className="relative">
          <MapPin className="absolute top-3.5 left-3 text-slate-500" size={17} />
          <input type="search" aria-label="Location" placeholder="Location" value={location} onChange={e => setLocation(e.target.value)} className={field+" pl-10"} />
        </label>
        <select aria-label="Experience level" value={level} onChange={e => setLevel(e.target.value)} className={field+" pl-3"}>
          <option value="">All levels</option>
          {[...new Set(jobs?.map(j => j.experience_level))].map(item => <option key={item}>{item}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="mr-auto font-semibold" role="status">{jobs && `${filtered.length} open role${filtered.length === 1 ? "" : "s"}`}</span>
        {(query || location || level || savedOnly) && <button onClick={() => { setQuery(""); setLocation(""); setLevel(""); setSavedOnly(false); }} className="text-brand hover:underline">Clear filters</button>}
        <button aria-pressed={savedOnly} onClick={() => setSavedOnly(!savedOnly)} className="secondary-action gap-2 px-3 py-2 aria-pressed:border-blue-400 aria-pressed:bg-blue-50 aria-pressed:text-brand">
          <Bookmark size={15} /> Saved ({savedCount})
        </button>
      </div>
      {error ? <p role="alert">Could not load roles. <button onClick={() => window.location.reload()} className="text-brand underline">Try again</button></p>
      : !jobs ? <Skeleton className="h-72 w-full" />
      : !filtered.length ? <p className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-600">
        {savedOnly && !savedCount ? "Bookmark a role to save it in this browser." : jobs.length ? "No matching roles. Try clearing a filter." : "No roles are open right now."}
      </p> : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map(job => (
            <article key={job.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-6 shadow-xs [overflow-wrap:anywhere]">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Building2 size={18} className="shrink-0 text-brand" />
                <span className="mr-auto">{job.company_name}</span>
                <SaveRoleButton title={job.title} saved={ids.includes(job.id)} onClick={() => toggle(job.id)} compact />
              </div>
              <h2 className="mt-4 font-display text-xl font-bold tracking-tight"><Link href={`/jobs/${job.id}`} className="hover:text-brand">{job.title}</Link></h2>
              <p className="mt-3 text-sm text-slate-600">{job.location} · {job.experience_level}</p>
              <p className="mt-1 text-sm font-medium">{job.employment_type}{job.salary_range && " · " + job.salary_range}</p>
              <div className="my-5 flex grow flex-wrap content-start gap-2">
                {[...new Set(job.required_skills)].map(skill => <span key={skill} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium">{skill}</span>)}
              </div>
              <p className="mb-4 flex items-center gap-2 border-t border-slate-200 pt-4 text-xs text-slate-600"><Timer size={16} /> {job.assessment_minutes ?? 12} min test · {job.pass_threshold ?? 70}+ resume match</p>
              <Link className="primary-action gap-2 py-3 text-sm" href={`/jobs/${job.id}`}>View &amp; apply <ArrowRight size={15} /></Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
