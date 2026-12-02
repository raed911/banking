-- Support access: only an MFA platform admin; temporary owner rights; hidden from the team list; notified; expires.
do $$
declare adm uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); m1 uuid; r jsonb; n int;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (adm, 'sp-admin-' || adm || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (ub, 'sp-b-' || ub || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  insert into public.platform_admins (user_id) values (adm);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Support B', 'support-b-' || substr(ub::text, 1, 8));

  -- admin without MFA, or a merchant, cannot
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  begin r := public.admin_start_support(m1, 4); raise exception 'FAIL: aal1 admin entered'; exception when insufficient_privilege then null; end;
  assert not public.has_merchant_permission(m1, 'customers.read'), 'FAIL: admin had access before';

  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.admin_start_support(m1, 100);
  assert r ->> 'error' = 'invalid_hours', 'FAIL: hours limit';
  r := public.admin_start_support(m1, 4);
  assert (r ->> 'ok')::boolean, 'FAIL: start ' || r::text;
  assert public.has_merchant_permission(m1, 'programs.manage') and private.is_merchant_owner(m1), 'FAIL: no owner rights';
  insert into public.loyalty_programs (merchant_id, name, type, status, stamps_required) values (m1, 'Prépa VAYRO', 'stamps', 'active', 10);

  -- the merchant does not see support in their team, but is notified
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  select count(*) into n from public.merchant_team(m1);
  assert n = 1, 'FAIL: support listed in team (' || n || ')';
  assert exists (select 1 from public.notifications where merchant_id = m1 and type = 'support.access'), 'FAIL: not notified';
  assert exists (select 1 from public.loyalty_programs where merchant_id = m1 and name = 'Prépa VAYRO'), 'FAIL: admin work not visible';

  -- access expires by itself
  perform set_config('role', 'postgres', true);
  update public.merchant_members set support_until = now() - interval '1 minute' where merchant_id = m1 and user_id = adm;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert not public.has_merchant_permission(m1, 'programs.manage') and not public.is_merchant_member(m1), 'FAIL: expired access still works';
  r := public.admin_start_support(m1, 2);
  assert public.is_merchant_member(m1), 'FAIL: restart';
  r := public.admin_end_support(m1);
  assert not public.is_merchant_member(m1), 'FAIL: end';
  assert (select count(*) from public.audit_logs where merchant_id = m1 and action like 'support.%') >= 3, 'FAIL: audit';
  raise exception 'ALL_TESTS_PASSED';
end $$;
