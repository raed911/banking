-- White-label partners: credit, fixed VAYRO share, price approvals, statements, payment, graduated restrictions, isolation.
do $$
declare adm uuid := gen_random_uuid(); pu uuid := gen_random_uuid(); mu uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  pid uuid; m1 uuid; plan_year uuid; plan_month uuid; r jsonb; aid uuid; sid uuid; n int;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (adm, 'pt-adm-' || adm || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (pu, 'pt-p-' || pu || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (mu, 'pt-m-' || mu || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (other, 'pt-o-' || other || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  insert into public.platform_admins (user_id) values (adm);
  perform set_config('role', 'authenticated', true);

  -- admin creates the partner (credit 1 550 TND for the test) with the standard price list
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  pid := public.admin_create_partner('Sharikto', 'sharikto-' || substr(pu::text, 1, 6), 'fid-' || substr(pu::text, 1, 6) || '.example.tn', 1550000, 50, 7);
  assert (select count(*) from public.partner_plans where partner_id = pid) = 4, 'FAIL: price list';
  select id into plan_year from public.partner_plans where partner_id = pid and months = 12;
  select id into plan_month from public.partner_plans where partner_id = pid and months = 1;

  perform set_config('role', 'postgres', true);
  insert into public.partner_members (partner_id, user_id) values (pid, pu);
  perform set_config('role', 'authenticated', true);

  -- a merchant signs up on the partner domain (the server attaches it)
  perform set_config('request.jwt.claims', json_build_object('sub', mu, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Salon Partenaire', 'salon-pt-' || substr(mu::text, 1, 6));
  perform set_config('role', 'postgres', true);
  update public.merchants set partner_id = pid where id = m1;
  perform set_config('role', 'authenticated', true);

  -- partner sees its merchant, activates one year at 1 500 TND: full price on the credit, VAYRO share stays 499.5
  perform set_config('request.jwt.claims', json_build_object('sub', pu, 'role', 'authenticated')::text, true);
  select count(*) into n from public.partner_merchants(pid);
  assert n = 1, 'FAIL: partner merchants';
  r := public.partner_activate(m1, plan_year, 1500000);
  assert (r ->> 'ok')::boolean and not (r ->> 'pending')::boolean, 'FAIL: activate ' || r::text;
  assert (select share_millimes from public.partner_activations where id = (r ->> 'id')::uuid) = 499500, 'FAIL: share must be 50% of reference';
  perform set_config('role', 'postgres', true);
  assert (select status from public.subscriptions where merchant_id = m1) = 'active'
     and (select current_period_end from public.subscriptions where merchant_id = m1) > now() + interval '11 months', 'FAIL: subscription not extended';
  perform set_config('role', 'authenticated', true);
  assert ((public.partner_overview(pid)) ->> 'used')::bigint = 1500000, 'FAIL: credit used';

  -- 1 500 + 99 > 1 550: refused
  r := public.partner_activate(m1, plan_month, null);
  assert r ->> 'error' = 'credit_exhausted', 'FAIL: over credit ' || r::text;

  -- the merchant itself cannot activate, another user sees nothing
  perform set_config('request.jwt.claims', json_build_object('sub', mu, 'role', 'authenticated')::text, true);
  r := public.partner_activate(m1, plan_month, null);
  assert r ->> 'error' = 'forbidden', 'FAIL: merchant activated itself';
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  select count(*) into n from public.partner_activations;
  assert n = 0, 'FAIL: stranger sees activations';

  -- statement, then payment frees the credit
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select id into sid from public.partner_settlements where partner_id = pid and status = 'open';
  if sid is null then r := public.admin_close_partner_statement(pid); sid := (r ->> 'id')::uuid; end if;
  assert (select due_millimes from public.partner_settlements where id = sid) = 499500, 'FAIL: statement due';
  r := public.admin_mark_partner_paid(sid, 'VIR-001');
  assert (r ->> 'ok')::boolean and ((public.partner_overview(pid)) ->> 'used')::bigint = 0, 'FAIL: payment did not free credit';

  -- price below reference waits for approval; approved → active with the same fixed share
  perform set_config('request.jwt.claims', json_build_object('sub', pu, 'role', 'authenticated')::text, true);
  r := public.partner_activate(m1, plan_month, 70000, 'petit salon');
  assert (r ->> 'pending')::boolean, 'FAIL: low price not pending ' || r::text;
  aid := (r ->> 'id')::uuid;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.admin_decide_partner_price(aid, true);
  assert (select status from public.partner_activations where id = aid) = 'active' and (select share_millimes from public.partner_activations where id = aid) = 49500, 'FAIL: approval';

  -- 31 days late → partner and its merchants suspended; paid → everything back
  r := public.admin_close_partner_statement(pid); sid := (r ->> 'id')::uuid;
  perform set_config('role', 'postgres', true);
  update public.partner_settlements set due_at = now() - interval '31 days' where id = sid;
  perform private.partner_enforce(pid);
  assert (select status from public.partners where id = pid) = 'suspended' and (select status from public.merchants where id = m1) = 'suspended', 'FAIL: suspension';
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pu, 'role', 'authenticated')::text, true);
  r := public.partner_activate(m1, plan_month, null);
  assert r ->> 'error' = 'partner_suspended', 'FAIL: suspended partner activated';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.admin_mark_partner_paid(sid);
  assert (select status from public.partners where id = pid) = 'active' and (select status from public.merchants where id = m1) = 'active', 'FAIL: reactivation after payment';
  raise exception 'ALL_TESTS_PASSED';
end $$;
