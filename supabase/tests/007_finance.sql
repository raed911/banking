-- Finance: owner-only access, automatic income from the ledger (and reversal), recurring expenses, summary.
do $$
declare ua uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); m1 uuid; prog uuid; cust uuid; card uuid; r jsonb; tx uuid; n int; cashier uuid; rec uuid;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (ua, 'fi-a-' || ua || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (uc, 'fi-c-' || uc || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Fin A', 'fin-a-' || substr(ua::text, 1, 8));
  insert into public.loyalty_programs (merchant_id, name, type, status, stamps_required, cooldown_minutes, max_earn_per_day)
  values (m1, 'Carte', 'stamps', 'active', 10, 0, 10) returning id into prog;
  insert into public.customers (merchant_id, first_name, phone) values (m1, 'Amel', '+21624000001') returning id into cust;
  insert into public.loyalty_cards (merchant_id, program_id, customer_id) values (m1, prog, cust) returning id into card;

  -- amount typed at the scanner → automatic income; reversal removes it
  r := public.apply_loyalty_transaction(card, 'earn', 1, 'fin-0001', null, 'scanner', 40000);
  r := public.apply_loyalty_transaction(card, 'earn', 1, 'fin-0002', null, 'scanner', 25500);
  tx := (r ->> 'transaction_id')::uuid;
  assert (select count(*) from public.finance_entries where merchant_id = m1 and kind = 'income' and source = 'loyalty') = 2, 'FAIL: auto income';
  r := public.reverse_transaction(tx, 'erreur');
  assert (select coalesce(sum(amount_millimes), 0) from public.finance_entries where merchant_id = m1 and kind = 'income') = 40000, 'FAIL: reversal not removed from income';

  -- owner adds a manual expense; automatic income can't be deleted by hand
  insert into public.finance_entries (merchant_id, kind, category, amount_millimes, occurred_on, label, status, due_on)
  values (m1, 'expense', 'rent', 600000, current_date, 'Loyer', 'unpaid', current_date + 1);
  delete from public.finance_entries where merchant_id = m1 and source = 'loyalty';
  assert (select count(*) from public.finance_entries where merchant_id = m1 and source = 'loyalty') = 1, 'FAIL: auto income deletable';
  begin
    insert into public.finance_entries (merchant_id, kind, category, amount_millimes, occurred_on) values (m1, 'income', 'rent', 1000, current_date);
    raise exception 'FAIL: invalid category accepted';
  exception when check_violation then null; end;
  r := public.finance_summary(m1, date_trunc('month', current_date)::date, current_date);
  assert (r ->> 'income')::bigint = 40000 and (r ->> 'expense')::bigint = 600000 and (r ->> 'unpaid')::bigint = 600000, 'FAIL: summary ' || r;

  -- a cashier of the same shop sees nothing and can't read the summary
  perform set_config('role', 'postgres', true);
  select id into cashier from public.roles where merchant_id = m1 and key = 'cashier';
  insert into public.merchant_members (merchant_id, user_id, role_id, status) values (m1, uc, cashier, 'active');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  select count(*) into n from public.finance_entries where merchant_id = m1;
  assert n = 0, 'FAIL: cashier sees finance';
  begin
    r := public.finance_summary(m1, current_date - 30, current_date);
    raise exception 'FAIL: cashier read summary';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.finance_entries (merchant_id, kind, category, amount_millimes, occurred_on) values (m1, 'expense', 'other', 1000, current_date);
    raise exception 'FAIL: cashier added expense';
  exception when insufficient_privilege then null; end;

  -- monthly recurring expense is generated once per month
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  insert into public.finance_recurring (merchant_id, label, category, amount_millimes, day_of_month) values (m1, 'STEG', 'utilities', 90000, 1) returning id into rec;
  perform set_config('role', 'postgres', true);
  r := private.run_finance_daily();
  r := private.run_finance_daily();
  assert (select count(*) from public.finance_entries where recurring_id = rec) = 1, 'FAIL: recurring generated ' || (select count(*) from public.finance_entries where recurring_id = rec) || ' times';
  assert exists (select 1 from public.notifications where merchant_id = m1 and type = 'finance.due'), 'FAIL: due reminder';
  raise exception 'ALL_TESTS_PASSED';
end $$;
