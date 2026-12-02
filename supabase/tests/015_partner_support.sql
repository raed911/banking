-- Partner support access: only into the partner's own businesses; the business is notified; never another's.
do $$
declare adm uuid := gen_random_uuid(); pu uuid := gen_random_uuid(); mu uuid := gen_random_uuid(); ou uuid := gen_random_uuid(); pid uuid; m1 uuid; m2 uuid; r jsonb;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (pu, 'ps-p-' || pu || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (mu, 'ps-m-' || mu || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (ou, 'ps-o-' || ou || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (adm, 'ps-a-' || adm || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  insert into public.platform_admins (user_id) values (adm);
  insert into public.partners (name, slug) values ('Partner S', 'partner-s-' || substr(pu::text, 1, 6)) returning id into pid;
  insert into public.partner_members (partner_id, user_id) values (pid, pu);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', mu, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Mine', 'ps-mine-' || substr(mu::text, 1, 6));
  perform set_config('request.jwt.claims', json_build_object('sub', ou, 'role', 'authenticated')::text, true);
  m2 := public.create_merchant('Not mine', 'ps-other-' || substr(ou::text, 1, 6));
  perform set_config('role', 'postgres', true);
  update public.merchants set partner_id = pid where id = m1;
  perform set_config('role', 'authenticated', true);

  perform set_config('request.jwt.claims', json_build_object('sub', pu, 'role', 'authenticated')::text, true);
  r := public.partner_start_support(m2, 4);
  assert r ->> 'error' = 'forbidden', 'FAIL: partner entered a business that is not theirs';
  r := public.partner_start_support(m1, 4);
  assert (r ->> 'ok')::boolean and public.has_merchant_permission(m1, 'customers.view'), 'FAIL: partner support ' || r::text;
  assert not public.is_merchant_member(m2), 'FAIL: leak';
  perform set_config('role', 'postgres', true);
  assert exists (select 1 from public.notifications where merchant_id = m1 and type = 'support.access' and title like 'Partner S%'), 'FAIL: not notified';
  perform set_config('role', 'authenticated', true);
  r := public.admin_end_support(m1);
  assert not public.is_merchant_member(m1), 'FAIL: leave';

  -- VAYRO admin entering a partner's business: the business sees its partner's name, never VAYRO's
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.admin_start_support(m1, 2);
  assert (r ->> 'ok')::boolean, 'FAIL: admin support into a partner business ' || r::text;
  perform set_config('role', 'postgres', true);
  assert (select title from public.merchant_members where merchant_id = m1 and user_id = adm) = 'Support Partner S', 'FAIL: support title shows VAYRO';
  assert not exists (select 1 from public.notifications where merchant_id = m1 and (title like '%VAYRO%' or body like '%VAYRO%')), 'FAIL: partner business told about VAYRO';
  raise exception 'ALL_TESTS_PASSED';
end $$;
