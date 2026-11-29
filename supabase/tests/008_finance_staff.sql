-- Staff & salaries: proration, advances deducted, one salary per month, owner only.
do $$
declare ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); m1 uuid; s1 uuid; s2 uuid; r jsonb; mon date := date_trunc('month', current_date)::date; n int;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (ua, 'st-a-' || ua || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (ub, 'st-b-' || ub || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Staff A', 'staff-a-' || substr(ua::text, 1, 8));
  insert into public.finance_staff (merchant_id, full_name, job_title, monthly_salary_millimes, pay_day, start_date)
  values (m1, 'Nadia', 'Coiffeuse', 900000, 1, mon - interval '2 months') returning id into s1;
  -- second worker starts on day 16 of a 30-day month → half salary (approx.)
  insert into public.finance_staff (merchant_id, full_name, monthly_salary_millimes, start_date)
  values (m1, 'Sana', 600000, date '2026-11-16') returning id into s2;
  r := public.salary_due(s2, date '2026-11-01');
  assert (r ->> 'base')::bigint = 300000 and (r ->> 'worked_days')::int = 15, 'FAIL: proration ' || r;
  r := public.salary_due(s2, date '2026-10-01');
  assert (r ->> 'base')::bigint = 0, 'FAIL: before start ' || r;

  -- advance of 200 TND this month, then pay → 700 TND
  insert into public.finance_entries (merchant_id, kind, category, amount_millimes, occurred_on, label, staff_id, salary_month, salary_kind)
  values (m1, 'expense', 'salaries', 200000, current_date, 'Avance', s1, mon, 'advance');
  r := public.salary_due(s1, mon);
  assert (r ->> 'due')::bigint = 700000 and (r ->> 'advances')::bigint = 200000, 'FAIL: due after advance ' || r;
  r := public.pay_salary(s1, mon);
  assert (r ->> 'ok')::boolean and (r ->> 'amount')::bigint = 700000, 'FAIL: pay ' || r;
  r := public.pay_salary(s1, mon);
  assert r ->> 'error' = 'already_paid', 'FAIL: paid twice ' || r;
  assert (select sum(amount_millimes) from public.finance_entries where staff_id = s1 and salary_month = mon) = 900000, 'FAIL: total salary expense';
  assert ((public.salary_due(s1, mon)) ->> 'paid')::bigint = 700000, 'FAIL: paid flag';

  -- other shop owner sees nothing and cannot pay
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  perform public.create_merchant('Staff B', 'staff-b-' || substr(ub::text, 1, 8));
  select count(*) into n from public.finance_staff where merchant_id = m1;
  assert n = 0, 'FAIL: B sees A staff';
  r := public.pay_salary(s2, date '2026-11-01');
  assert r ->> 'error' = 'forbidden', 'FAIL: B paid A salary';

  -- pay-day reminder
  perform set_config('role', 'postgres', true);
  perform private.run_salary_reminders();
  assert exists (select 1 from public.notifications where merchant_id = m1 and type = 'finance.salaries'), 'FAIL: salary reminder';
  raise exception 'ALL_TESTS_PASSED';
end $$;
