-- Apply after schema.sql and 20261229_v2_hardening.sql. No browser grants.
begin;
create table if not exists public.stripe_accounts (
  employer_id uuid primary key references public.employers(id) on delete cascade,
  customer_id text not null unique,
  livemode boolean not null,
  subscription_id text unique,
  subscription_status text not null default 'none',
  cancel_at_period_end boolean not null default false,
  entitled boolean not null default false,
  revision integer not null default 0,
  updated_at timestamptz not null default now()
);
create table if not exists public.stripe_events (
  event_id text primary key,
  employer_id uuid not null references public.employers(id) on delete cascade,
  processed_at timestamptz not null default now()
);
alter table public.stripe_accounts enable row level security;
alter table public.stripe_events enable row level security;
revoke all on public.stripe_accounts, public.stripe_events from public, anon, authenticated;
grant select, insert, update on public.stripe_accounts to service_role;
grant select, insert on public.stripe_events to service_role;

-- Stripe may deliver events concurrently, repeatedly or out of order. A revision
-- conflict requires fetching Stripe's current subscription state again.
create or replace function public.sync_stripe_subscription(
  p_customer text, p_live boolean, p_revision integer, p_event text,
  p_subscription text, p_status text, p_cancel boolean, p_paid boolean
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  account public.stripe_accounts%rowtype;
begin
  select * into strict account from public.stripe_accounts
    where customer_id = p_customer and livemode = p_live for update;
  if exists (select 1 from public.stripe_events where event_id = p_event) then
    return 'duplicate';
  end if;
  if account.revision <> p_revision then return 'retry'; end if;
  if p_paid and (p_subscription is null or p_status <> 'active') then
    raise exception 'Invalid subscription state';
  end if;
  insert into public.stripe_events(event_id, employer_id) values (p_event, account.employer_id);
  update public.stripe_accounts set subscription_id = p_subscription,
    subscription_status = p_status, cancel_at_period_end = p_cancel, entitled = p_paid,
    revision = revision + 1, updated_at = now() where employer_id = account.employer_id;
  -- Never revoke an independently provisioned plan for an abandoned checkout.
  if p_paid or account.entitled then
    update public.employers set plan_tier = case when p_paid then 'pro_monthly' else 'free_pilot' end
      where id = account.employer_id;
  end if;
  if p_paid is distinct from account.entitled or account.subscription_status <> p_status
    or account.cancel_at_period_end <> p_cancel then
    insert into public.audit_logs(employer_id,actor_email,actor_role,action,entity_type,entity_id,summary)
      values (account.employer_id,'stripe','system','billing.subscription_updated','billing',p_event,
        'Stripe subscription ' || p_status || case when p_cancel then ' (cancels at period end)' else '' end);
  end if;
  return 'applied';
end;
$$;
revoke all on function public.sync_stripe_subscription(text,boolean,integer,text,text,text,boolean,boolean)
  from public, anon, authenticated;
grant execute on function public.sync_stripe_subscription(text,boolean,integer,text,text,text,boolean,boolean)
  to service_role;

-- Serialize concurrent publications for a workspace, including direct RLS writes.
create or replace function public.check_active_job_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare tier text;
begin
  if new.is_active then
    select plan_tier into strict tier from public.employers where id=new.employer_id for update;
    if tier='free_pilot' and exists (select 1 from public.jobs
        where employer_id=new.employer_id and is_active and id<>new.id) then
      raise exception 'Active role limit reached' using errcode='VH001';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists check_active_job_limit on public.jobs;
create trigger check_active_job_limit before insert or update of is_active, employer_id on public.jobs
  for each row execute function public.check_active_job_limit();
commit;
