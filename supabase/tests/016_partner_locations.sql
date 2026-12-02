-- Points of sale in partner activations: VAYRO's share counts every point of sale in full; the partner's price is free
-- (only below ONE point of sale's reference does VAYRO decide); the subscription gets that many points of sale.
do $$
declare adm uuid := gen_random_uuid(); pu uuid := gen_random_uuid(); mu uuid := gen_random_uuid();
  pid uuid; m1 uuid; plan_month uuid; r jsonb; used bigint;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (adm, 'pl-adm-' || adm || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (pu, 'pl-p-' || pu || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (mu, 'pl-m-' || mu || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  insert into public.platform_admins (user_id) values (adm);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  pid := public.admin_create_partner('Locs', 'locs-' || substr(pu::text, 1, 6), null, 5000000, 50, 7);
  select id into plan_month from public.partner_plans where partner_id = pid and months = 1;
  perform set_config('role', 'postgres', true);
  update public.partner_plans set reference_millimes = 99000 where id = plan_month;
  insert into public.partner_members (partner_id, user_id) values (pid, pu);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', mu, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Deux boutiques', 'deux-btq-' || substr(mu::text, 1, 6));
  perform set_config('role', 'postgres', true);
  update public.merchants set partner_id = pid where id = m1;
  perform set_config('role', 'authenticated', true);

  -- 2 points of sale sold 120 TND (discount on the 2nd): active, VAYRO's share stays 50% × 2 × 99 = 99 TND
  perform set_config('request.jwt.claims', json_build_object('sub', pu, 'role', 'authenticated')::text, true);
  r := public.partner_activate(m1, plan_month, 120000, null, 2);
  assert (r ->> 'ok')::boolean and not (r ->> 'pending')::boolean, 'FAIL: 2 PDV ' || r::text;
  assert (select share_millimes from public.partner_activations where id = (r ->> 'id')::uuid) = 99000, 'FAIL: share must count both points of sale';
  assert (select reference_millimes from public.partner_activations where id = (r ->> 'id')::uuid) = 198000, 'FAIL: reference total';
  assert (select locations_paid from public.partner_merchants(pid) where merchant_id = m1) = 2, 'FAIL: partner sees 2 PDV';
  perform set_config('role', 'postgres', true);
  assert (select quantity from public.subscriptions where merchant_id = m1) = 2, 'FAIL: subscription quantity';

  -- the business can now open its 2nd point of sale, not a 3rd
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', mu, 'role', 'authenticated')::text, true);
  insert into public.locations (merchant_id, name, is_active) values (m1, 'Boutique 2', true);
  begin
    insert into public.locations (merchant_id, name, is_active) values (m1, 'Boutique 3', true);
    raise exception 'FAIL: 3rd point of sale opened for free';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;

  -- 3 points of sale sold below VAYRO's share: allowed (partner's choice), the credit carries VAYRO's share
  perform set_config('request.jwt.claims', json_build_object('sub', pu, 'role', 'authenticated')::text, true);
  used := (public.partner_overview(pid) ->> 'used')::bigint;
  r := public.partner_activate(m1, plan_month, 100000, null, 3);
  assert (r ->> 'ok')::boolean and not (r ->> 'pending')::boolean, 'FAIL: 3 PDV ' || r::text;
  assert (select share_millimes from public.partner_activations where id = (r ->> 'id')::uuid) = 148500, 'FAIL: share 3 PDV';
  assert (public.partner_overview(pid) ->> 'used')::bigint = used + 148500, 'FAIL: credit must carry at least VAYRO''s share';

  -- below the price of ONE point of sale: VAYRO decides
  r := public.partner_activate(m1, plan_month, 50000, null, 2);
  assert (r ->> 'pending')::boolean, 'FAIL: below one reference must wait ' || r::text;
  r := public.partner_activate(m1, plan_month, 100000, null, 0);
  assert r ->> 'error' = 'invalid_locations', 'FAIL: 0 PDV';
  raise exception 'ALL_TESTS_PASSED';
end $$;
