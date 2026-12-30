-- Run after schema.sql. Resolve any existing duplicate pending requests
-- with the owner before applying. This migration never discards financial records.
begin;

create unique index if not exists billing_requests_one_pending_per_employer
    on public.billing_requests (employer_id) where status = 'pending';

-- Only the authenticated server may create requests after checking the owner.
drop policy if exists "Employers can create own billing requests" on public.billing_requests;
revoke insert, update, delete on public.billing_requests from anon, authenticated;

-- An operator verifies settlement independently before calling this RPC.
-- A request id, client reference, or redirect alone never grants access.
create or replace function public.review_billing_request(
    request_id uuid, decision text, operator_email text
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
    workspace_id uuid;
begin
    if decision is null or decision not in ('approved', 'rejected')
       or nullif(btrim(operator_email), '') is null then
        raise exception 'A decision and operator email are required';
    end if;

    update public.billing_requests
       set status = decision
     where id = request_id and status = 'pending'
     returning employer_id into workspace_id;
    if not found then
        raise exception 'Request is missing or already reviewed';
    end if;

    if decision = 'approved' then
        update public.employers set plan_tier = 'pro_monthly'
         where id = workspace_id;
    end if;

    insert into public.audit_logs
        (employer_id, actor_email, actor_role, action, entity_type, entity_id, summary)
    values
        (workspace_id, btrim(operator_email), 'operator', 'billing.' || decision,
         'billing', request_id::text, 'Pro activation request ' || decision);
    return workspace_id;
end;
$$;

revoke all on function public.review_billing_request(uuid, text, text)
    from public, anon, authenticated;
grant execute on function public.review_billing_request(uuid, text, text) to service_role;

commit;
