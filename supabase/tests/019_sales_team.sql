-- Sales team: a business signed up through a rep's link is attributed to the rep; the rep earns 20% of the first
-- payment and 10% of renewals, a bonus when the monthly target is reached; the rep sees only its own figures;
-- a paid month is frozen; partner businesses cannot be attributed.
do $$
declare adm uuid := gen_random_uuid(); ru uuid := gen_random_uuid(); r2u uuid := gen_random_uuid(); mu uuid := gen_random_uuid();
  rid uuid; r2 uuid; m1 uuid; cur date := date_trunc('month', now() at time zone 'Africa/Tunis')::date; mo record;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at, email_confirmed_at) values
    (adm, 'st-adm-' || adm || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now(), now()),
    (ru, 'st-rep-' || ru || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now(), now()),
    (r2u, 'st-rep2-' || r2u || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now(), now()),
    (mu, 'st-m-' || mu || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now(), now());
  insert into public.platform_admins (user_id) values (adm);

  -- the admin creates two reps (20% / 10%, salary 600, target 2 new customers → bonus 100)
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  rid := public.admin_save_sales_rep(null, 'Rep Un', 'st-rep-' || ru || '@test.vayro', null, 'rep-' || substr(ru::text, 1, 6), 600000, 20, 10, 2, 100000, cur, null);
  r2 := public.admin_save_sales_rep(null, 'Rep Deux', 'st-rep2-' || r2u || '@test.vayro', null, 'rp2-' || substr(r2u::text, 1, 6), 600000, 20, 10, 0, 0, cur, null);
  assert (select user_id from public.sales_reps where id = rid) = ru, 'FAIL: existing account linked by email';

  -- a business signs up through the rep's link
  perform set_config('request.jwt.claims', json_build_object('sub', mu, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Client du commercial', 'client-com-' || substr(mu::text, 1, 6));
  assert public.attach_sales_rep(m1, 'rep-' || substr(ru::text, 1, 6)), 'FAIL: attribution';
  assert not public.attach_sales_rep(m1, 'rp2-' || substr(r2u::text, 1, 6)), 'FAIL: attributed twice';
  begin
    perform public.sales_rep_months(rid);
    raise exception 'FAIL: a merchant read a rep';
  exception when insufficient_privilege then null;
  end;

  -- it pays 297 (first payment, 20% = 59.4) then renews 999 (10% = 99.9)
  perform set_config('role', 'postgres', true);
  insert into public.payments (merchant_id, amount_millimes, method, received_at) values (m1, 297000, 'cash', now() - interval '1 minute');
  insert into public.payments (merchant_id, amount_millimes, method, received_at) values (m1, 999000, 'cash', now());

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ru, 'role', 'authenticated')::text, true);
  assert public.my_sales_rep() = rid, 'FAIL: my_sales_rep';
  assert (select commission_millimes from public.sales_rep_lines(rid) where kind = 'first') = 59400, 'FAIL: first 20%';
  assert (select commission_millimes from public.sales_rep_lines(rid) where kind = 'renewal') = 99900, 'FAIL: renewal 10%';
  select * into mo from public.sales_rep_months(rid) where month = cur;
  assert mo.new_customers = 1 and mo.bonus_millimes = 0, 'FAIL: target 2 not reached';
  assert mo.total_millimes = 600000 + 59400 + 99900, 'FAIL: month total ' || mo.total_millimes;
  assert (select commission_millimes from public.sales_rep_merchants(rid) where merchant_id = m1) = 159300, 'FAIL: per merchant';
  -- a rep never sees another rep
  begin
    perform public.sales_rep_months(r2);
    raise exception 'FAIL: rep read another rep';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*) from public.sales_reps) = 1, 'FAIL: rep sees only itself';

  -- target lowered to 1: the bonus is earned; the admin pays the month, later changes no longer touch it
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.admin_save_sales_rep(rid, 'Rep Un', 'st-rep-' || ru || '@test.vayro', null, 'rep-' || substr(ru::text, 1, 6), 600000, 20, 10, 1, 100000, cur, null);
  assert (select bonus_millimes from public.sales_rep_months(rid) where month = cur) = 100000, 'FAIL: bonus';
  perform public.admin_pay_sales_month(rid, cur);
  perform public.admin_save_sales_rep(rid, 'Rep Un', 'st-rep-' || ru || '@test.vayro', null, 'rep-' || substr(ru::text, 1, 6), 900000, 50, 50, 1, 100000, cur, null);
  select * into mo from public.sales_rep_months(rid) where month = cur;
  assert mo.paid_at is not null and mo.total_millimes = 859300, 'FAIL: paid month frozen ' || mo.total_millimes;
  begin
    perform public.admin_pay_sales_month(rid, cur);
    raise exception 'FAIL: paid twice';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;

  -- a rep who left earns nothing on later payments
  perform public.admin_save_sales_rep(rid, 'Rep Un', 'st-rep-' || ru || '@test.vayro', null, 'rep-' || substr(ru::text, 1, 6), 600000, 20, 10, 1, 100000, cur - 40, cur - 1);
  assert (select count(*) from public.sales_rep_lines(rid)) = 0, 'FAIL: commission after leaving';
  raise exception 'ALL_TESTS_PASSED';
end $$;
