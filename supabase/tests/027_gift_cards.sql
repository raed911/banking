-- Gift cards: sent by e-mail, activated with name + phone + birthday (no loyalty card), used once and only with that phone.
do $$
declare ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); m1 uuid; r jsonb; g uuid; tok text; ser text; cust uuid; n int; g2 uuid; tok2 text;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (ua, 'gc-a-' || ua || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (ub, 'gc-b-' || ub || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Gift A', 'gift-a-' || substr(ua::text, 1, 8));

  -- create: validation, then a gift card whose e-mail is queued
  r := public.create_gift_card(m1, 'Soin visage', 90000, 'Joyeux anniversaire !', 'Sarra', 'Leila', 'not-an-email', now() + interval '6 months');
  assert r ->> 'error' = 'validation', 'FAIL: bad e-mail accepted ' || r;
  r := public.create_gift_card(m1, '  ', null, null, null, null, 'leila@test.vayro', null);
  assert r ->> 'error' = 'validation', 'FAIL: empty title accepted ' || r;
  r := public.create_gift_card(m1, 'Soin visage', 90000, 'Joyeux anniversaire !', 'Sarra', 'Leila', ' Leila@Test.Vayro ', now() + interval '6 months');
  assert (r ->> 'ok')::boolean and r ->> 'serial' ~ '^G[A-Z2-9]{11}$', 'FAIL: create ' || r;
  g := (r ->> 'id')::uuid; tok := r ->> 'token'; ser := r ->> 'serial';
  assert (select recipient_email::text from public.gift_cards where id = g) = 'leila@test.vayro', 'FAIL: e-mail not normalized';
  perform set_config('role', 'postgres', true);
  assert exists (select 1 from private.job_queue where kind = 'email.gift' and payload ->> 'gift_card_id' = g::text), 'FAIL: e-mail not queued';
  perform set_config('role', 'authenticated', true);

  -- not activated yet: cannot be used in store
  r := public.redeem_gift_card(m1, ser, '+21624000111', 'k-0');
  assert r ->> 'error' = 'gift_not_claimed', 'FAIL: used before activation ' || r;

  -- only the server activates it (never the browser directly)
  begin
    r := public.claim_gift_card(tok, 'Leila', 'B.', '+21624000111', date '1995-04-12', false, 'fr');
    raise exception 'FAIL: authenticated can claim';
  exception when insufficient_privilege then null; end;
  perform set_config('role', 'anon', true);
  begin
    r := public.claim_gift_card(tok, 'Leila', 'B.', '+21624000111', date '1995-04-12', false, 'fr');
    raise exception 'FAIL: anon can claim';
  exception when insufficient_privilege then null; end;

  perform set_config('role', 'service_role', true);
  r := public.claim_gift_card(tok, 'Leila', 'B.', 'abc', date '1995-04-12', false, 'fr');
  assert r ->> 'error' = 'validation', 'FAIL: bad phone accepted ' || r;
  r := public.claim_gift_card(tok, 'Leila', 'B.', '+21624000111', date '1995-04-12', false, 'fr');
  assert (r ->> 'ok')::boolean and r ->> 'serial' = ser, 'FAIL: claim ' || r;
  select customer_id into cust from public.gift_cards where id = g;
  assert (select status from public.gift_cards where id = g) = 'claimed', 'FAIL: not claimed';
  assert exists (select 1 from public.customers where id = cust and phone = '+21624000111' and birthday = date '1995-04-12' and source = 'gift' and email = 'leila@test.vayro' and not marketing_consent), 'FAIL: customer not created';
  assert not exists (select 1 from public.loyalty_cards where customer_id = cust), 'FAIL: a loyalty card was created';
  assert exists (select 1 from public.notifications where merchant_id = m1 and type = 'gift.claimed'), 'FAIL: no notification';
  -- the same phone opens it again; another phone cannot take it
  r := public.claim_gift_card(tok, 'Leila', null, '+21624000111', date '1995-04-12', false, 'fr');
  assert (r ->> 'ok')::boolean and (r ->> 'already')::boolean, 'FAIL: same phone refused ' || r;
  r := public.claim_gift_card(tok, 'Mona', null, '+21698000222', date '1990-01-01', false, 'fr');
  assert r ->> 'error' = 'already_claimed', 'FAIL: second phone took it ' || r;

  -- in store: wrong phone refused, right phone uses it once, a repeated request is idempotent
  perform set_config('role', 'authenticated', true);
  r := public.redeem_gift_card(m1, ser, '+21698000222', 'k-1');
  assert r ->> 'error' = 'gift_phone_mismatch', 'FAIL: wrong phone accepted ' || r;
  r := public.redeem_gift_card(m1, lower(ser), '+21624000111', 'k-2');
  assert (r ->> 'ok')::boolean and r ->> 'title' = 'Soin visage' and (r ->> 'amount_millimes')::bigint = 90000, 'FAIL: redeem ' || r;
  assert (select status from public.gift_cards where id = g) = 'used', 'FAIL: not used';
  r := public.redeem_gift_card(m1, ser, '+21624000111', 'k-2');
  assert (r ->> 'duplicate')::boolean, 'FAIL: idempotency ' || r;
  r := public.redeem_gift_card(m1, ser, '+21624000111', 'k-3');
  assert r ->> 'error' = 'gift_already_used', 'FAIL: used twice ' || r;
  perform set_config('role', 'postgres', true);
  assert exists (select 1 from private.job_queue where kind = 'gift.wallet' and payload ->> 'gift_card_id' = g::text), 'FAIL: pass not refreshed';

  -- an existing customer (same phone) is reused, not duplicated; resend can fix the address before activation
  perform set_config('role', 'authenticated', true);
  r := public.create_gift_card(m1, 'Brushing', null, null, null, null, 'typo@test.vayro', now() + interval '30 days');
  g2 := (r ->> 'id')::uuid; tok2 := r ->> 'token';
  r := public.resend_gift_card(g2, 'leila2@test.vayro');
  assert (r ->> 'ok')::boolean and (select recipient_email::text from public.gift_cards where id = g2) = 'leila2@test.vayro', 'FAIL: resend ' || r;
  perform set_config('role', 'service_role', true);
  r := public.claim_gift_card(tok2, 'Leila', null, '+21624000111', date '1995-04-12', true, 'fr');
  assert (r ->> 'ok')::boolean and (select customer_id from public.gift_cards where id = g2) = cust, 'FAIL: customer not reused ' || r;
  select count(*) into n from public.customers where merchant_id = m1 and phone = '+21624000111';
  assert n = 1, 'FAIL: duplicate customer';
  assert (select marketing_consent from public.customers where id = cust), 'FAIL: consent not recorded';
  perform set_config('role', 'authenticated', true);
  r := public.resend_gift_card(g2, 'other@test.vayro');
  assert r ->> 'error' = 'already_claimed', 'FAIL: address changed after activation ' || r;

  -- cancelled and expired cards
  r := public.create_gift_card(m1, 'Manucure', 30000, null, null, null, 'x@test.vayro', null);
  g2 := (r ->> 'id')::uuid; tok2 := r ->> 'token';
  r := public.cancel_gift_card(g2);
  assert (r ->> 'ok')::boolean, 'FAIL: cancel ' || r;
  perform set_config('role', 'service_role', true);
  r := public.claim_gift_card(tok2, 'Amel', null, '+21650000333', date '1999-09-09', false, 'fr');
  assert r ->> 'error' = 'cancelled', 'FAIL: cancelled claimed ' || r;
  perform set_config('role', 'authenticated', true);
  r := public.create_gift_card(m1, 'Pédicure', null, null, null, null, 'y@test.vayro', now() + interval '2 days');
  g2 := (r ->> 'id')::uuid; tok2 := r ->> 'token'; ser := r ->> 'serial';
  perform set_config('role', 'service_role', true);
  r := public.claim_gift_card(tok2, 'Amel', null, '+21650000333', date '1999-09-09', false, 'fr');
  perform set_config('role', 'postgres', true);
  update public.gift_cards set expires_at = now() - interval '1 minute' where id = g2;
  perform set_config('role', 'authenticated', true);
  r := public.redeem_gift_card(m1, ser, '+21650000333', 'k-4');
  assert r ->> 'error' = 'gift_expired' and (select status from public.gift_cards where id = g2) = 'expired', 'FAIL: expired used ' || r;
  perform set_config('role', 'postgres', true);
  update public.gift_cards set status = 'sent', expires_at = now() - interval '1 minute' where id = g2;
  r := private.run_gift_card_expiry();
  assert (r ->> 'expired')::int >= 1, 'FAIL: expiry job ' || r;

  -- clients cannot write gift cards; another business sees and uses nothing
  perform set_config('role', 'authenticated', true);
  begin
    update public.gift_cards set status = 'claimed' where merchant_id = m1;
    raise exception 'FAIL: gift cards writable';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  perform public.create_merchant('Gift B', 'gift-b-' || substr(ub::text, 1, 8));
  select count(*) into n from public.gift_cards where merchant_id = m1;
  assert n = 0, 'FAIL: B sees A gift cards';
  r := public.redeem_gift_card(m1, ser, '+21650000333', 'k-5');
  assert r ->> 'error' = 'forbidden', 'FAIL: B used A gift card';
  r := public.cancel_gift_card(g);
  assert r ->> 'error' = 'forbidden', 'FAIL: B cancelled A gift card';
  r := public.create_gift_card(m1, 'Hack', null, null, null, null, 'h@test.vayro', null);
  assert r ->> 'error' = 'forbidden', 'FAIL: B created for A';
  raise exception 'ALL_TESTS_PASSED';
end $$;
