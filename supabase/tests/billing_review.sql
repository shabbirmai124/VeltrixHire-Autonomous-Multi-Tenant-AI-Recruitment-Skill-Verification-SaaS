-- Synthetic fixtures for the disposable cluster in test_billing_database.py.
insert into auth.users values ('00000000-0000-4000-8000-000000000001');
insert into public.employers (id, email) select id, 'owner@example.test' from auth.users;

do $$
begin
    assert not has_function_privilege('authenticated',
        'public.review_billing_request(uuid,text,text)', 'EXECUTE');
    assert not has_function_privilege('anon',
        'public.review_billing_request(uuid,text,text)', 'EXECUTE');
    assert not has_table_privilege('authenticated', 'public.billing_requests', 'INSERT');
end;
$$;

set role service_role;
do $$
declare
    workspace uuid := '00000000-0000-4000-8000-000000000001';
    first_request uuid;
    second_request uuid;
begin
    insert into public.billing_requests (employer_id, payment_method, contact_phone)
        values (workspace, 'bkash', '000000') returning id into first_request;

    begin
        insert into public.billing_requests (employer_id, payment_method, contact_phone)
            values (workspace, 'nagad', '000000');
        raise exception 'Duplicate pending requests should fail';
    exception when unique_violation then null;
    end;

    perform public.review_billing_request(first_request, 'rejected', 'operator@example.test');
    assert (select plan_tier = 'free_pilot' from public.employers where id = workspace);

    insert into public.billing_requests (employer_id, payment_method, contact_phone)
        values (workspace, 'nagad', '000000') returning id into second_request;
    perform public.review_billing_request(second_request, 'approved', 'operator@example.test');
    assert (select plan_tier = 'pro_monthly' from public.employers where id = workspace);

    begin
        perform public.review_billing_request(second_request, 'rejected', 'operator@example.test');
        raise exception 'Double review should fail';
    exception when raise_exception then
        if sqlerrm <> 'Request is missing or already reviewed' then raise; end if;
    end;
    assert (select count(*) = 2 from public.audit_logs where employer_id = workspace);
end;
$$;
reset role;
