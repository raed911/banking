-- Wallet coupons: issue to a customer, redeem once from the pass QR, expiry, cancellation, tenant isolation.
do $$
declare ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); m1 uuid; prog uuid; cust uuid; card uuid; cp uuid; cp_old uuid; r jsonb; ic uuid; ser text; n int;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (ua, 'wc-a-' || ua || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (ub, 'wc-b-' || ub || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Coupon A', 'coupon-a-' || substr(ua::text, 1, 8));
  insert into public.loyalty_programs (merchant_id, name, type, status, stamps_required, cooldown_minutes) values (m1, 'Carte', 'stamps', 'active', 10, 0) returning id into prog;
  insert into public.customers (merchant_id, first_name, phone) values (m1, 'Sami', '+21624000777') returning id into cust;
  insert into public.loyalty_cards (merchant_id, program_id, customer_id) values (m1, prog, cust) returning id into card;
  insert into public.coupons (merchant_id, name, code, kind, value, status, per_customer_limit) values (m1, 'Bienvenue', 'BIENVENUE', 'percent', 20, 'active', 1) returning id into cp;
  insert into public.coupons (merchant_id, name, code, kind, status, ends_at, starts_at) values (m1, 'Ancien', 'ANCIEN', 'free_item', 'active', now() + interval '2 days', now() - interval '1 day') returning id into cp_old;

  -- issue: personal serial, validity capped by the coupon's own end date
  r := public.issue_coupon(cp, card, 14);
  assert (r ->> 'ok')::boolean and r ->> 'serial' ~ '^C[A-Z2-9]{9}$', 'FAIL: issue ' || r;
  ic := (r ->> 'id')::uuid; ser := r ->> 'serial';
  assert (select expires_at from public.issued_coupons where id = ic) between now() + interval '13 days' and now() + interval '15 days', 'FAIL: validity';
  r := public.issue_coupon(cp_old, card, 30);
  assert (select expires_at from public.issued_coupons where id = (r ->> 'id')::uuid) <= now() + interval '2 days', 'FAIL: capped by coupon end';
  r := public.issue_coupon(cp, card, 0);
  assert r ->> 'error' = 'invalid_validity', 'FAIL: zero days accepted';
  perform set_config('role', 'postgres', true);
  assert exists (select 1 from private.job_queue where kind = 'wallet.update' and payload ->> 'card_id' = card::text), 'FAIL: loyalty pass not refreshed';
  perform set_config('role', 'authenticated', true);

  -- redeem once from the pass; the second scan is refused; the same request repeated is idempotent
  r := public.redeem_issued_coupon(m1, lower(ser), 'k-1');
  assert (r ->> 'ok')::boolean and r ->> 'coupon' = 'Bienvenue', 'FAIL: redeem ' || r;
  assert (select status from public.issued_coupons where id = ic) = 'used', 'FAIL: not marked used';
  assert (select redemptions_count from public.coupons where id = cp) = 1, 'FAIL: count';
  perform set_config('role', 'postgres', true);
  assert exists (select 1 from private.job_queue where kind = 'coupon.wallet' and payload ->> 'issued_coupon_id' = ic::text), 'FAIL: coupon pass not voided';
  perform set_config('role', 'authenticated', true);
  r := public.redeem_issued_coupon(m1, ser, 'k-1');
  assert (r ->> 'duplicate')::boolean, 'FAIL: idempotency ' || r;
  r := public.redeem_issued_coupon(m1, ser, 'k-2');
  assert r ->> 'error' = 'coupon_already_used', 'FAIL: reuse ' || r;

  -- a second personal copy of the same coupon works even with per_customer_limit = 1 (each copy is single-use)
  r := public.issue_coupon(cp, card, 7);
  r := public.redeem_issued_coupon(m1, r ->> 'serial', 'k-3');
  assert (r ->> 'ok')::boolean, 'FAIL: second copy ' || r;

  -- expired copy is refused and flips to expired; cancelled copy too
  r := public.issue_coupon(cp, card, 7);
  perform set_config('role', 'postgres', true);
  update public.issued_coupons set expires_at = now() - interval '1 minute' where id = (r ->> 'id')::uuid;
  perform set_config('role', 'authenticated', true);
  ser := r ->> 'serial';
  r := public.redeem_issued_coupon(m1, ser, 'k-4');
  assert r ->> 'error' = 'coupon_expired' and (select status from public.issued_coupons where serial = ser) = 'expired', 'FAIL: expiry ' || r;
  r := public.issue_coupon(cp, card, 7);
  ic := (r ->> 'id')::uuid; ser := r ->> 'serial';
  r := public.cancel_issued_coupon(ic);
  assert (r ->> 'ok')::boolean, 'FAIL: cancel';
  r := public.redeem_issued_coupon(m1, ser, 'k-5');
  assert r ->> 'error' = 'coupon_inactive', 'FAIL: cancelled redeemed ' || r;

  -- the hourly job expires overdue copies
  r := public.issue_coupon(cp, card, 7);
  perform set_config('role', 'postgres', true);
  update public.issued_coupons set expires_at = now() - interval '1 minute' where id = (r ->> 'id')::uuid;
  r := private.run_coupon_expiry();
  assert (r ->> 'expired')::int >= 1, 'FAIL: expiry job ' || r;

  -- clients cannot write issued coupons; another merchant sees and redeems nothing
  perform set_config('role', 'authenticated', true);
  begin
    update public.issued_coupons set status = 'active' where merchant_id = m1;
    raise exception 'FAIL: issued coupons writable';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  perform public.create_merchant('Coupon B', 'coupon-b-' || substr(ub::text, 1, 8));
  select count(*) into n from public.issued_coupons where merchant_id = m1;
  assert n = 0, 'FAIL: B sees A coupons';
  r := public.redeem_issued_coupon(m1, ser, 'k-6');
  assert r ->> 'error' = 'forbidden', 'FAIL: B redeemed';
  r := public.issue_coupon(cp, card, 7);
  assert r ->> 'error' = 'forbidden', 'FAIL: B issued';
  raise exception 'ALL_TESTS_PASSED';
end $$;
