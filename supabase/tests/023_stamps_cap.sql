-- A stamps card stops at stamps_required (earn and manual adjust); the full reward brings it back to 0.
do $$
declare ua uuid := gen_random_uuid(); m1 uuid; prog uuid; cust uuid; card uuid; full_r uuid; r jsonb;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (ua, 'cap-' || ua || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Cap A', 'cap-a-' || substr(ua::text, 1, 8));
  insert into public.loyalty_programs (merchant_id, name, type, status, stamps_required, cooldown_minutes, max_earn_per_day, max_earn_per_transaction)
  values (m1, 'Carte', 'stamps', 'active', 10, 0, 100, 20) returning id into prog;
  insert into public.customers (merchant_id, first_name, phone) values (m1, 'Rim', '+21624000999') returning id into cust;
  insert into public.loyalty_cards (merchant_id, program_id, customer_id) values (m1, prog, cust) returning id into card;
  insert into public.rewards (merchant_id, program_id, name, cost) values (m1, prog, 'Café offert', 10) returning id into full_r;

  r := public.apply_loyalty_transaction(card, 'earn', 8, 'cap-key-e1', null, 'scanner');
  assert (r ->> 'balance')::int = 8, 'FAIL: earn 8 ' || r;
  r := public.apply_loyalty_transaction(card, 'earn', 3, 'cap-key-e2', null, 'scanner');
  assert r ->> 'error' = 'over_required' and (r ->> 'max')::int = 2, 'FAIL: 8+3 must be refused ' || r;
  r := public.apply_loyalty_transaction(card, 'earn', 2, 'cap-key-e3', null, 'scanner');
  assert (r ->> 'balance')::int = 10, 'FAIL: reach 10 ' || r;
  r := public.apply_loyalty_transaction(card, 'earn', 1, 'cap-key-e4', null, 'scanner');
  assert r ->> 'error' = 'card_full', 'FAIL: 11th stamp ' || r;
  r := public.apply_loyalty_transaction(card, 'adjust', 1, 'cap-key-a1', null, 'dashboard', null, 'geste');
  assert r ->> 'error' = 'card_full', 'FAIL: adjust above full ' || r;
  r := public.apply_loyalty_transaction(card, 'adjust', -1, 'cap-key-a2', null, 'dashboard', null, 'erreur');
  assert (r ->> 'balance')::int = 9, 'FAIL: negative adjust ' || r;
  r := public.apply_loyalty_transaction(card, 'adjust', 1, 'cap-key-a3', null, 'dashboard', null, 'retour');
  assert (r ->> 'balance')::int = 10, 'FAIL: adjust back to 10 ' || r;
  assert (select balance from public.loyalty_cards where id = card) = 10, 'FAIL: balance above 10';

  r := public.redeem_reward(card, full_r, 'cap-key-r1');
  assert (r ->> 'ok')::boolean and (select balance from public.loyalty_cards where id = card) = 0, 'FAIL: reward resets to 0 ' || r;
  r := public.apply_loyalty_transaction(card, 'earn', 1, 'cap-key-e5', null, 'scanner');
  assert (r ->> 'balance')::int = 1, 'FAIL: new cycle ' || r;
  raise exception 'ALL_TESTS_PASSED';
end $$;
