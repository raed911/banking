-- Partner price list: the partner chooses its displayed prices (VAYRO's reference untouched), its merchants see them and
-- can send a request to the partner; other partners and other merchants cannot.
do $$
declare adm uuid := gen_random_uuid(); pu uuid := gen_random_uuid(); mu uuid := gen_random_uuid(); ou uuid := gen_random_uuid();
  pid uuid; m1 uuid; plan_year uuid; r jsonb;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (adm, 'pp-adm-' || adm || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (pu, 'pp-p-' || pu || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (mu, 'pp-m-' || mu || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (ou, 'pp-o-' || ou || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  insert into public.platform_admins (user_id) values (adm);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  pid := public.admin_create_partner('Prix', 'prix-' || substr(pu::text, 1, 6), null, 5000000, 50, 7);
  perform set_config('role', 'postgres', true);
  select id into plan_year from public.partner_plans where partner_id = pid and months = 12;
  insert into public.partner_members (partner_id, user_id) values (pid, pu);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', mu, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Client prix', 'client-prix-' || substr(mu::text, 1, 6));
  perform set_config('role', 'postgres', true);
  update public.merchants set partner_id = pid where id = m1;

  -- default: the reference price is displayed
  set local role anon;
  assert (select price_millimes from public.partner_public_prices(pid) where id = plan_year) = 999000, 'FAIL: default display price';
  assert (select count(*) from public.partner_public_prices(pid)) = 4, 'FAIL: 4 public plans';
  reset role;

  -- the partner shows 899 for the year; the reference (VAYRO's share base) does not move
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pu, 'role', 'authenticated')::text, true);
  perform public.partner_set_display_price(plan_year, 899000);
  assert (select price_millimes from public.partner_public_prices(pid) where id = plan_year) = 899000, 'FAIL: display price';
  perform set_config('role', 'postgres', true);
  assert (select reference_millimes from public.partner_plans where id = plan_year) = 999000, 'FAIL: reference changed';

  -- someone else cannot change the partner's prices
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ou, 'role', 'authenticated')::text, true);
  begin
    perform public.partner_set_display_price(plan_year, 1000);
    raise exception 'FAIL: stranger changed a partner price';
  exception when insufficient_privilege then null;
  end;
  -- nor send a request on behalf of the business
  begin
    perform public.merchant_request_partner_plan(m1, plan_year, 1);
    raise exception 'FAIL: stranger sent a request';
  exception when insufficient_privilege then null;
  end;

  -- the business asks for 2 points of sale for a year: the partner gets a notice with the displayed price
  perform set_config('request.jwt.claims', json_build_object('sub', mu, 'role', 'authenticated')::text, true);
  r := public.merchant_request_partner_plan(m1, plan_year, 2);
  assert (r ->> 'ok')::boolean, 'FAIL: request ' || r::text;
  r := public.merchant_request_partner_plan(m1, plan_year, 0);
  assert r ->> 'error' = 'invalid_locations', 'FAIL: 0 PDV';
  perform set_config('role', 'postgres', true);
  assert exists (select 1 from public.partner_notices where partner_id = pid and kind = 'plan_request' and body like 'Client prix demande la formule 12 mois pour 2 point(s) de vente — 1798 TND.'),
    'FAIL: notice ' || coalesce((select body from public.partner_notices where partner_id = pid and kind = 'plan_request' limit 1), 'none');
  raise exception 'ALL_TESTS_PASSED';
end $$;
