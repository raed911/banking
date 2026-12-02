-- Milestone gifts: claimable at the milestone without using stamps, once per cycle; the full reward starts a new cycle.
do $$
declare ua uuid := gen_random_uuid(); m1 uuid; prog uuid; cust uuid; card uuid; mid uuid; full_r uuid; r jsonb; i int;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (ua, 'ms-a-' || ua || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Milestone A', 'milestone-a-' || substr(ua::text, 1, 8));
  insert into public.loyalty_programs (merchant_id, name, type, status, stamps_required, cooldown_minutes, max_earn_per_day, max_earn_per_transaction) values (m1, 'Carte', 'stamps', 'active', 8, 0, 100, 10) returning id into prog;
  insert into public.customers (merchant_id, first_name, phone) values (m1, 'Sami', '+21624000888') returning id into cust;
  insert into public.loyalty_cards (merchant_id, program_id, customer_id) values (m1, prog, cust) returning id into card;
  insert into public.rewards (merchant_id, program_id, name, cost, is_milestone) values (m1, prog, '-50%', 4, true) returning id into mid;
  insert into public.rewards (merchant_id, program_id, name, cost) values (m1, prog, 'Soin offert', 8) returning id into full_r;

  r := public.apply_loyalty_transaction(card, 'earn', 3, 'milestone-key-e1', null, 'scanner');
  assert (r ->> 'ok')::boolean, 'FAIL: earn1 ' || r::text;
  r := public.redeem_reward(card, mid, 'milestone-key-r1');
  assert r ->> 'error' = 'insufficient_balance', 'FAIL: milestone before reaching it ' || r::text;
  r := public.apply_loyalty_transaction(card, 'earn', 1, 'milestone-key-e2', null, 'scanner');
  assert (r ->> 'ok')::boolean, 'FAIL: earn2 ' || r::text;
  r := public.redeem_reward(card, mid, 'milestone-key-r2');
  assert (r ->> 'ok')::boolean and (r ->> 'milestone')::boolean and (r ->> 'balance')::int = 4, 'FAIL: milestone claim ' || r::text;
  assert (select balance from public.loyalty_cards where id = card) = 4, 'FAIL: milestone used stamps';
  assert (public.redeem_reward(card, mid, 'milestone-key-r2') ->> 'duplicate')::boolean, 'FAIL: idempotency';
  r := public.redeem_reward(card, mid, 'milestone-key-r3');
  assert r ->> 'error' = 'milestone_claimed', 'FAIL: claimed twice ' || r::text;
  assert mid = any(public.card_claimed_milestones(card)), 'FAIL: claimed list';

  -- keep going to the full card, redeem it → new cycle, milestone available again at 4
  r := public.apply_loyalty_transaction(card, 'earn', 4, 'milestone-key-e3', null, 'scanner');
  r := public.redeem_reward(card, full_r, 'milestone-key-r4');
  assert (r ->> 'ok')::boolean and (select balance from public.loyalty_cards where id = card) = 0, 'FAIL: full reward ' || r::text;
  assert cardinality(public.card_claimed_milestones(card)) = 0, 'FAIL: new cycle keeps old milestone';
  r := public.apply_loyalty_transaction(card, 'earn', 5, 'milestone-key-e4', null, 'scanner');
  r := public.redeem_reward(card, mid, 'milestone-key-r5');
  assert (r ->> 'ok')::boolean, 'FAIL: milestone next cycle ' || r::text;
  raise exception 'ALL_TESTS_PASSED';
end $$;
