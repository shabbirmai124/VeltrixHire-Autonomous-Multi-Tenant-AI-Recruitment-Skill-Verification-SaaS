-- Save the application and any assessment, and consume exactly one screening.
-- A duplicate email or failed assessment rolls the entire transaction back.
begin;
create or replace function public.save_screening(
  p_application jsonb, p_questions jsonb, p_seconds integer
) returns uuid language plpgsql security invoker set search_path = public, extensions as $$
declare
  a public.applications%rowtype;
  workspace uuid;
  application uuid;
begin
  a := jsonb_populate_record(null::public.applications, p_application);
  select employer_id into strict workspace from public.jobs where id=a.job_id and is_active for share;
  update public.employers set screenings_used=screenings_used+1
    where id=workspace and (plan_tier='pro_monthly' or screenings_used<max_screenings);
  if not found then raise exception 'Screening quota exhausted' using errcode='VH002'; end if;
  insert into public.applications (
    job_id, candidate_name, candidate_email, linkedin_github_url, resume_storage_path,
    resume_text, years_of_experience, strongest_project, education, extracted_skills,
    extracted_profile, resume_embedding, embedding_model, semantic_similarity, rubric_score,
    match_score, matched_strengths, missing_gaps, ai_reasoning_summary, ai_latency_ms,
    technical_score, final_score, stage
  ) values (
    a.job_id, a.candidate_name, a.candidate_email, a.linkedin_github_url, a.resume_storage_path,
    a.resume_text, a.years_of_experience, a.strongest_project, a.education, a.extracted_skills,
    a.extracted_profile, a.resume_embedding, a.embedding_model, a.semantic_similarity, a.rubric_score,
    a.match_score, a.matched_strengths, a.missing_gaps, a.ai_reasoning_summary, a.ai_latency_ms,
    a.technical_score, a.final_score, a.stage
  ) returning id into application;
  if a.stage='Testing' then
    if jsonb_array_length(p_questions) is distinct from 3 or p_seconds not between 300 and 1800 then
      raise exception 'Invalid assessment';
    end if;
    insert into public.assessments(application_id,questions,time_limit_seconds,status)
      values(application,p_questions,p_seconds,'pending');
  end if;
  return application;
end;
$$;
revoke all on function public.save_screening(jsonb,jsonb,integer) from public, anon, authenticated;
grant execute on function public.save_screening(jsonb,jsonb,integer) to service_role;


-- Only the verified invitation endpoint may bind a user to another workspace.
revoke insert, update, delete on public.employer_members from public, anon, authenticated;
create unique index if not exists one_active_workspace_per_member
  on public.employer_members(user_id) where status = 'active';


-- Claim each in-progress attempt once and publish the score in the same transaction.
create or replace function public.complete_assessment(p_id uuid, p_grade jsonb, p_final double precision)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare g public.assessments%rowtype;
begin
  g := jsonb_populate_record(null::public.assessments, p_grade);
  update public.assessments set
    answers=g.answers, question_evaluations=g.question_evaluations, submitted_at=g.submitted_at,
    time_taken_seconds=g.time_taken_seconds, tab_switches=g.tab_switches,
    paste_burst_count=g.paste_burst_count, overtime_flagged=g.overtime_flagged,
    technical_score=g.technical_score, grading_feedback=g.grading_feedback,
    ai_latency_ms=g.ai_latency_ms, status='graded',
    sandbox_language=coalesce(g.sandbox_language,sandbox_language),
    sandbox_code=coalesce(g.sandbox_code,sandbox_code),
    sandbox_output=coalesce(g.sandbox_output,sandbox_output)
    where application_id=p_id and status='in_progress';
  if not found then return false; end if;
  update public.applications set technical_score=g.technical_score, final_score=p_final,
    stage=case when stage='Testing' then 'Completed' else stage end where id=p_id;
  if not found then raise exception 'Missing application'; end if;
  return true;
end;
$$;
revoke all on function public.complete_assessment(uuid,jsonb,double precision) from public, anon, authenticated;
grant execute on function public.complete_assessment(uuid,jsonb,double precision) to service_role;
commit;
