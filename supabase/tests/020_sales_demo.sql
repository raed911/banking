-- Sales demo: each rep gets one demo business it owns, never expiring, never creditable to a rep;
-- leaving suspends it; a merchant cannot open a demo.
do $$
declare adm uuid := gen_random_uuid(); ru uuid := gen_random_uuid(); mu uuid := gen_random_uuid();
  rid uuid; d1 uuid; d2 uuid; m1 uuid; cur date := date_trunc('month', now() at time zone 'Africa/Tunis')::date;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at, email_confirmed_at) values
    (adm, 'sd-adm-' || adm || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now(), now()),
    (ru, 'sd-rep-' || ru || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now(), now()),
    (mu, 'sd-m-' || mu || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now(), now());
  insert into public.platform_admins (user_id) values (adm);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  rid := public.admin_save_sales_rep(null, 'Rep Démo', 'sd-rep-' || ru || '@test.vayro', null, 'sd-' || substr(ru::text, 1, 6), 600000, 20, 10, 0, 0, cur, null);

  -- a plain merchant has no demo
  perform set_config('request.jwt.claims', json_build_object('sub', mu, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Commerce normal', 'sd-normal-' || substr(mu::text, 1, 6));
  begin
    perform public.sales_rep_demo();
    raise exception 'FAIL: a merchant opened a demo';
  exception when insufficient_privilege then null;
  end;

  -- the rep opens its demo twice: same business, owned by the rep, entitled far ahead
  perform set_config('request.jwt.claims', json_build_object('sub', ru, 'role', 'authenticated')::text, true);
  d1 := public.sales_rep_demo();
  d2 := public.sales_rep_demo();
  assert d1 = d2, 'FAIL: one demo per rep';
  assert public.is_merchant_member(d1), 'FAIL: rep owns its demo';
  assert public.merchant_is_entitled(d1), 'FAIL: demo usable';
  -- the rep cannot credit its own demo (nor any business it creates) to itself
  assert not public.attach_sales_rep(d1, 'sd-' || substr(ru::text, 1, 6)), 'FAIL: demo credited';

  perform set_config('role', 'postgres', true);
  assert (select is_demo from public.merchants where id = d1), 'FAIL: demo flag';
  assert (select trial_ends_at > now() + interval '10 years' from public.subscriptions where merchant_id = d1), 'FAIL: demo never expires';
  perform private.run_subscription_maintenance();
  assert (select status = 'trialing' from public.subscriptions where merchant_id = d1), 'FAIL: cron expired the demo';

  -- the admin cannot credit a demo either; the rep leaves → demo suspended
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  begin
    perform public.admin_set_merchant_sales_rep(d1, rid);
    raise exception 'FAIL: admin credited a demo';
  exception when raise_exception then
    if sqlerrm <> 'not_found' then raise; end if;
  end;
  perform public.admin_save_sales_rep(rid, 'Rep Démo', 'sd-rep-' || ru || '@test.vayro', null, 'sd-' || substr(ru::text, 1, 6), 600000, 20, 10, 0, 0, cur, (now() at time zone 'Africa/Tunis')::date - 1);
  perform set_config('role', 'postgres', true);
  assert (select status = 'suspended' from public.merchants where id = d1), 'FAIL: demo suspended after leaving';
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ru, 'role', 'authenticated')::text, true);
  begin
    perform public.sales_rep_demo();
    raise exception 'FAIL: former rep reopened its demo';
  exception when insufficient_privilege then null;
  end;
  raise exception 'ALL_TESTS_PASSED';
end $$;
