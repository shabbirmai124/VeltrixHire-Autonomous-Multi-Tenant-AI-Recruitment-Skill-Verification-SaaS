import type { PublicJob } from "@/lib/types";

export function searchJobs(
  jobs: PublicJob[],
  query: string,
  location: string,
  level: string,
  savedIds?: string[]
): PublicJob[] {
  const terms = query.trim().toLowerCase().split(/\s+/);
  const place = location.trim().toLowerCase();
  return jobs.filter((job) => {
    if (!job.is_active || (savedIds && !savedIds.includes(job.id))) return false;
    if (level && job.experience_level !== level) return false;
    if (!job.location.toLowerCase().includes(place)) return false;
    const text = [
      job.title, job.company_name, job.department, job.employment_type,
      job.description, ...job.required_skills,
    ].join(" ").toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

export function parseBookmarks(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const ids: unknown = JSON.parse(raw);
    return Array.isArray(ids) ? [...new Set(ids.filter((id): id is string => typeof id === "string"))] : [];
  } catch {
    return [];
  }
}
