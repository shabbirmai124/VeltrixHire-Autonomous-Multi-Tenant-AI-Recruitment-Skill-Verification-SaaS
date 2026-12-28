-- =============================================================================
-- VeltrixHire — Full Production Schema (PostgreSQL + pgvector + RLS + RBAC)
-- Tables: employers, employer_members, jobs, applications, assessments,
--         application_notes, ai_traces, billing_requests
-- Run this script in the Supabase Dashboard -> SQL Editor.
-- =============================================================================

-- 1. Extensions
create extension if not exists pgcrypto;
create extension if not exists vector;

-- 2. Employers Table (Multi-Tenant Company Workspaces & SaaS Quotas)
create table if not exists public.employers (
    id uuid primary key references auth.users(id) on delete cascade,
    company_name text not null default 'My Company',
    email text not null,
    plan_tier text not null default 'free_pilot'
        check (plan_tier in ('free_pilot', 'pro_monthly')),
    max_screenings integer not null default 15,
    screenings_used integer not null default 0,
    calendly_url text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_employers_email on public.employers (email);

-- 3. Multi-Tenant RBAC Workspace Members
create table if not exists public.employer_members (
    id uuid primary key default gen_random_uuid(),
    employer_id uuid not null references public.employers(id) on delete cascade,
    user_id uuid references auth.users(id) on delete set null,
    email text not null,
    role text not null default 'reviewer'
        check (role in ('owner', 'recruiter', 'reviewer')),
    status text not null default 'invited'
        check (status in ('invited', 'active')),
    created_at timestamptz not null default now(),
    unique (employer_id, email)
);

create index if not exists idx_employer_members_user_id on public.employer_members (user_id);
create index if not exists idx_employer_members_email on public.employer_members (email);

-- 4. Jobs Table
create table if not exists public.jobs (
    id uuid primary key default gen_random_uuid(),
    employer_id uuid not null references public.employers(id) on delete cascade,
    company_name text not null default 'VeltrixHire Partner',
    title text not null,
    department text not null default 'Engineering',
    experience_level text not null default 'Mid-Senior',
    location text not null default 'Remote',
    salary_range text,
    employment_type text not null default 'Full-time',
    calendly_url text,
    description text not null,
    required_skills text[] not null default '{}',
    pass_threshold integer not null default 70
        check (pass_threshold between 50 and 90),
    assessment_minutes integer not null default 12
        check (assessment_minutes between 5 and 30),
    job_embedding vector(768),
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_jobs_employer_id on public.jobs (employer_id);
create index if not exists idx_jobs_is_active on public.jobs (is_active);
create index if not exists idx_jobs_embedding_hnsw
    on public.jobs using hnsw (job_embedding vector_cosine_ops);

-- 5. Applications Table (Candidate Submission + Parsed CV + Hybrid Match Score)
create table if not exists public.applications (
    id uuid primary key default gen_random_uuid(),
    job_id uuid not null references public.jobs(id) on delete cascade,
    candidate_name text not null,
    candidate_email text not null,
    linkedin_github_url text,
    resume_storage_path text,
    resume_text text not null,
    years_of_experience double precision default 0,
    strongest_project text,
    education text,
    extracted_skills jsonb not null default '[]'::jsonb,
    extracted_profile jsonb not null default '{}'::jsonb,
    resume_embedding vector(768),
    semantic_similarity double precision not null default 0,
    rubric_score double precision not null default 0,
    match_score double precision not null default 0,
    matched_strengths jsonb not null default '[]'::jsonb,
    missing_gaps jsonb not null default '[]'::jsonb,
    ai_reasoning_summary text,
    ai_latency_ms integer not null default 0,
    technical_score double precision not null default 0,
    final_score double precision not null default 0,
    stage text not null default 'Applied'
        check (stage in ('Applied', 'Testing', 'Completed', 'Shortlisted', 'Rejected')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (job_id, candidate_email)
);

create index if not exists idx_applications_job_id on public.applications (job_id);
create index if not exists idx_applications_stage on public.applications (stage);
create index if not exists idx_applications_final_score
    on public.applications (job_id, final_score desc);
create index if not exists idx_applications_resume_embedding_hnsw
    on public.applications using hnsw (resume_embedding vector_cosine_ops);

-- 6. Assessments Table (3 Personalized Questions + Server Timer + Anti-Cheat)
create table if not exists public.assessments (
    id uuid primary key default gen_random_uuid(),
    application_id uuid not null unique references public.applications(id) on delete cascade,
    questions jsonb not null default '[]'::jsonb,
    answers jsonb not null default '[]'::jsonb,
    question_evaluations jsonb not null default '[]'::jsonb,
    sandbox_language text default 'python',
    sandbox_code text,
    sandbox_output text,
    assessment_started_at timestamptz,
    submitted_at timestamptz,
    time_limit_seconds integer not null default 720,
    time_taken_seconds integer,
    tab_switches integer not null default 0,
    paste_burst_count integer not null default 0,
    overtime_flagged boolean not null default false,
    technical_score double precision not null default 0,
    grading_feedback text,
    ai_latency_ms integer not null default 0,
    status text not null default 'pending'
        check (status in ('pending', 'in_progress', 'submitted', 'graded')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_assessments_application_id on public.assessments (application_id);
create index if not exists idx_assessments_status on public.assessments (status);

-- 7. Collaborative Hiring Team Notes
create table if not exists public.application_notes (
    id uuid primary key default gen_random_uuid(),
    application_id uuid not null references public.applications(id) on delete cascade,
    employer_id uuid not null references public.employers(id) on delete cascade,
    author_email text not null,
    note text not null,
    created_at timestamptz not null default now()
);

create index if not exists idx_application_notes_app_id on public.application_notes (application_id, created_at desc);

-- 8. AI Agent Observability & Token/Cost Traces
create table if not exists public.ai_traces (
    id uuid primary key default gen_random_uuid(),
    employer_id uuid references public.employers(id) on delete set null,
    job_id uuid references public.jobs(id) on delete set null,
    application_id uuid references public.applications(id) on delete set null,
    operation text not null,
    model text not null,
    prompt_tokens integer not null default 0,
    completion_tokens integer not null default 0,
    total_tokens integer not null default 0,
    estimated_cost_usd double precision not null default 0,
    latency_ms integer not null default 0,
    status text not null default 'ok',
    error_message text,
    created_at timestamptz not null default now()
);

create index if not exists idx_ai_traces_employer_created on public.ai_traces (employer_id, created_at desc);

-- 9. Billing Upgrade Requests Table (Local bKash / Nagad / Bank Onboarding)
create table if not exists public.billing_requests (
    id uuid primary key default gen_random_uuid(),
    employer_id uuid not null references public.employers(id) on delete cascade,
    payment_method text not null
        check (payment_method in ('bkash', 'nagad', 'bank_transfer', 'stripe')),
    contact_phone text not null,
    transaction_reference text,
    notes text,
    status text not null default 'pending'
        check (status in ('pending', 'approved', 'rejected')),
    created_at timestamptz not null default now()
);

create index if not exists idx_billing_requests_employer_id on public.billing_requests (employer_id);

-- 9b. Workspace Immutable Audit Logs
create table if not exists public.audit_logs (
    id uuid primary key default gen_random_uuid(),
    employer_id uuid not null references public.employers(id) on delete cascade,
    actor_email text not null,
    actor_role text not null,
    action text not null,
    entity_type text not null,
    entity_id text,
    summary text not null,
    created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_employer_created on public.audit_logs (employer_id, created_at desc);

-- 10. Updated-at Trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists trg_employers_updated_at on public.employers;
create trigger trg_employers_updated_at
    before update on public.employers
    for each row execute function public.set_updated_at();

drop trigger if exists trg_jobs_updated_at on public.jobs;
create trigger trg_jobs_updated_at
    before update on public.jobs
    for each row execute function public.set_updated_at();

drop trigger if exists trg_applications_updated_at on public.applications;
create trigger trg_applications_updated_at
    before update on public.applications
    for each row execute function public.set_updated_at();

drop trigger if exists trg_assessments_updated_at on public.assessments;
create trigger trg_assessments_updated_at
    before update on public.assessments
    for each row execute function public.set_updated_at();

-- 11. Create a personal workspace for every Supabase Auth signup
create or replace function public.handle_new_employer()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
    insert into public.employers (
        id,
        company_name,
        email,
        plan_tier,
        max_screenings,
        screenings_used
    )
    values (
        new.id,
        coalesce(nullif(trim(new.raw_user_meta_data ->> 'company_name'), ''), 'My Company'),
        coalesce(new.email, ''),
        'free_pilot',
        15,
        0
    )
    on conflict (id) do nothing;
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_employer();

-- 12. Helper for Workspace Membership Check
create or replace function public.is_workspace_member(target_employer_id uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
    select target_employer_id = auth.uid()
        or exists (
            select 1
            from public.employer_members m
            where m.employer_id = target_employer_id
              and m.user_id = auth.uid()
              and m.status = 'active'
              and m.role in ('recruiter', 'reviewer')
        );
$$;

-- Recruiters can edit jobs and stages. Reviewers retain read access and notes.
create or replace function public.can_edit_workspace(target_employer_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
    select target_employer_id = auth.uid() or exists (
        select 1 from public.employer_members m
        where m.employer_id = target_employer_id and m.user_id = auth.uid()
          and m.status = 'active' and m.role = 'recruiter'
    );
$$;

-- 13. Semantic Vector Similarity RPC (Cosine Similarity in pgvector)
create or replace function public.match_applications_for_job(
    target_job_id uuid,
    query_embedding vector(768),
    match_limit integer default 25
)
returns table (
    application_id uuid,
    candidate_name text,
    candidate_email text,
    stage text,
    semantic_similarity double precision,
    match_score double precision,
    technical_score double precision,
    final_score double precision
)
language sql
stable
as $$
    select
        a.id as application_id,
        a.candidate_name,
        a.candidate_email,
        a.stage,
        1 - (a.resume_embedding <=> query_embedding) as semantic_similarity,
        a.match_score,
        a.technical_score,
        a.final_score
    from public.applications a
    join public.jobs j on j.id = a.job_id
    where a.job_id = target_job_id
      and a.resume_embedding is not null
      and (
          public.is_workspace_member(j.employer_id)
          or current_setting('role', true) = 'service_role'
      )
    order by a.resume_embedding <=> query_embedding asc
    limit least(greatest(coalesce(match_limit, 25), 1), 50);
$$;

-- 14. Row Level Security (Multi-Tenant Isolation)
alter table public.employers enable row level security;
alter table public.employer_members enable row level security;
alter table public.jobs enable row level security;
alter table public.applications enable row level security;
alter table public.assessments enable row level security;
alter table public.application_notes enable row level security;
alter table public.ai_traces enable row level security;
alter table public.billing_requests enable row level security;
alter table public.audit_logs enable row level security;

drop policy if exists "Employers can view own profile" on public.employers;
create policy "Employers can view own profile"
    on public.employers for select
    using (public.is_workspace_member(id));

drop policy if exists "Employers can update own profile" on public.employers;
create policy "Employers can update own profile"
    on public.employers for update
    using (auth.uid() = id)
    with check (auth.uid() = id);

drop policy if exists "Members can view workspace roster" on public.employer_members;
create policy "Members can view workspace roster"
    on public.employer_members for select
    using (public.is_workspace_member(employer_id) or user_id = auth.uid());

drop policy if exists "Owners manage workspace roster" on public.employer_members;
create policy "Owners manage workspace roster"
    on public.employer_members for all
    using (auth.uid() = employer_id)
    with check (
        auth.uid() = employer_id and user_id is null
        and status = 'invited' and role in ('recruiter', 'reviewer')
    );

drop policy if exists "Public can view active jobs" on public.jobs;
create policy "Public can view active jobs"
    on public.jobs for select
    using (is_active = true or public.is_workspace_member(employer_id));

drop policy if exists "Employers can insert own jobs" on public.jobs;
create policy "Employers can insert own jobs"
    on public.jobs for insert
    with check (public.can_edit_workspace(employer_id));

drop policy if exists "Employers can update own jobs" on public.jobs;
create policy "Employers can update own jobs"
    on public.jobs for update
    using (public.can_edit_workspace(employer_id))
    with check (public.can_edit_workspace(employer_id));

drop policy if exists "Employers can delete own jobs" on public.jobs;
create policy "Employers can delete own jobs"
    on public.jobs for delete
    using (auth.uid() = employer_id);

drop policy if exists "Employers can view applications for own jobs" on public.applications;
create policy "Employers can view applications for own jobs"
    on public.applications for select
    using (
        exists (
            select 1 from public.jobs j
            where j.id = applications.job_id
              and public.is_workspace_member(j.employer_id)
        )
    );

drop policy if exists "Employers can update applications for own jobs" on public.applications;
create policy "Employers can update applications for own jobs"
    on public.applications for update
    using (
        exists (
            select 1 from public.jobs j
            where j.id = applications.job_id
              and public.can_edit_workspace(j.employer_id)
        )
    );

drop policy if exists "Employers can view assessments for own jobs" on public.assessments;
create policy "Employers can view assessments for own jobs"
    on public.assessments for select
    using (
        exists (
            select 1
            from public.applications a
            join public.jobs j on j.id = a.job_id
            where a.id = assessments.application_id
              and public.is_workspace_member(j.employer_id)
        )
    );

drop policy if exists "Workspace members view notes" on public.application_notes;
create policy "Workspace members view notes"
    on public.application_notes for select
    using (public.is_workspace_member(employer_id));

drop policy if exists "Workspace members insert notes" on public.application_notes;
create policy "Workspace members insert notes"
    on public.application_notes for insert
    with check (public.is_workspace_member(employer_id));

drop policy if exists "Workspace members view traces" on public.ai_traces;
create policy "Workspace members view traces"
    on public.ai_traces for select
    using (public.is_workspace_member(employer_id));

drop policy if exists "Employers can view own billing requests" on public.billing_requests;
create policy "Employers can view own billing requests"
    on public.billing_requests for select
    using (auth.uid() = employer_id);

drop policy if exists "Employers can create own billing requests" on public.billing_requests;
create policy "Employers can create own billing requests"
    on public.billing_requests for insert
    with check (auth.uid() = employer_id);

drop policy if exists "Workspace members view audit logs" on public.audit_logs;
create policy "Workspace members view audit logs"
    on public.audit_logs for select
    using (public.is_workspace_member(employer_id));

drop policy if exists "Workspace members insert audit logs" on public.audit_logs;
create policy "Workspace members insert audit logs"
    on public.audit_logs for insert
    with check (public.is_workspace_member(employer_id));

-- 15. Private Storage Bucket for Candidate PDF Resumes
insert into storage.buckets (id, name, public)
values ('resumes', 'resumes', false)
on conflict (id) do nothing;

-- 16. A verified user decides whether to join. No service keys reach the browser.
create or replace function public.workspace_invitations()
returns table (id uuid, company_name text, owner_email text, role text)
language sql stable security definer set search_path = ''
as $$
    select m.id, e.company_name, e.email, m.role
    from public.employer_members m
    join public.employers e on e.id = m.employer_id
    join auth.users u on u.id = auth.uid()
    where u.email_confirmed_at is not null and lower(u.email) = lower(m.email)
      and m.user_id is null and m.status = 'invited' and m.employer_id <> u.id
      and m.role in ('recruiter', 'reviewer')
    order by m.created_at desc;
$$;

create or replace function public.accept_workspace_invitation(invitation_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
    actor uuid := auth.uid();
begin
    if actor is null then return false; end if;
    -- Serialize simultaneous accept requests for one person across tabs.
    perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
    if exists (
        select 1 from public.employer_members where user_id = actor and status = 'active'
    ) then return false; end if;

    update public.employer_members m
    set user_id = actor, status = 'active'
    from auth.users u
    where m.id = invitation_id and m.user_id is null and m.status = 'invited'
      and m.role in ('recruiter', 'reviewer') and m.employer_id <> actor
      and u.id = actor and u.email_confirmed_at is not null
      and lower(u.email) = lower(m.email);
    return found;
end;
$$;

create or replace function public.leave_workspace(workspace_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
    delete from public.employer_members
    where user_id = auth.uid() and employer_id = workspace_id
      and status = 'active' and role in ('recruiter', 'reviewer');
    return found;
end;
$$;

revoke all on function public.workspace_invitations() from public, anon;
revoke all on function public.accept_workspace_invitation(uuid) from public, anon;
revoke all on function public.leave_workspace(uuid) from public, anon;
grant execute on function public.workspace_invitations() to authenticated;
grant execute on function public.accept_workspace_invitation(uuid) to authenticated;
grant execute on function public.leave_workspace(uuid) to authenticated;
