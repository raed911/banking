-- 3-month subscription (297 TND): offered to VAYRO's merchants and in every partner's price list, new partners included.
do $$
declare adm uuid := gen_random_uuid(); pid uuid; n int;
begin
  if not exists (select 1 from public.plan_prices pr join public.plans p on p.id = pr.plan_id
                 where p.key = 'pro' and pr.period = 'quarterly' and pr.interval_months = 3 and pr.amount_millimes = 297000 and pr.is_active) then
    raise exception 'VAYRO 3-month price missing';
  end if;
  select count(*) into n from public.partners pa where not exists (select 1 from public.partner_plans pp where pp.partner_id = pa.id and pp.months = 3 and pp.reference_millimes = 297000);
  if n > 0 then raise exception '% partner(s) without the 3-month plan', n; end if;
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (adm, 'q-adm-' || adm || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  insert into public.platform_admins (user_id) values (adm);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  pid := public.admin_create_partner('Quarter', 'quarter-' || substr(adm::text, 1, 6), null, 5000000, 50, 7);
  perform set_config('role', 'postgres', true);
  if not exists (select 1 from public.partner_plans where partner_id = pid and months = 3 and reference_millimes = 297000) then
    raise exception 'new partner lacks the 3-month plan';
  end if;
  select count(*) into n from public.partner_plans where partner_id = pid;
  if n <> 4 then raise exception 'expected 4 partner plans, got %', n; end if;
  raise exception 'ALL_TESTS_PASSED';
end $$;
