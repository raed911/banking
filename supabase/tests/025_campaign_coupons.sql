-- A campaign's coupon: one personal copy per recipient (retry-safe), server only, same checks as a staff gift.
do $$
declare ua uuid := gen_random_uuid(); m1 uuid; m2 uuid; prog uuid; prog2 uuid; cust uuid; card uuid; card2 uuid; cp uuid; cp_off uuid;
  camp uuid; camp_off uuid; camp_none uuid; r jsonb; ic uuid; denied boolean := false;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (ua, 'cc-' || ua || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Camp A', 'camp-a-' || substr(ua::text, 1, 8));
  m2 := public.create_merchant('Camp B', 'camp-b-' || substr(ua::text, 1, 8));
  insert into public.loyalty_programs (merchant_id, name, type, status, stamps_required, cooldown_minutes) values (m1, 'Carte', 'stamps', 'active', 10, 0) returning id into prog;
  insert into public.loyalty_programs (merchant_id, name, type, status, stamps_required, cooldown_minutes) values (m2, 'Carte', 'stamps', 'active', 10, 0) returning id into prog2;
  insert into public.customers (merchant_id, first_name, phone) values (m1, 'Sami', '+21624000555') returning id into cust;
  insert into public.loyalty_cards (merchant_id, program_id, customer_id) values (m1, prog, cust) returning id into card;
  insert into public.customers (merchant_id, first_name, phone) values (m2, 'Rim', '+21624000556') returning id into cust;
  insert into public.loyalty_cards (merchant_id, program_id, customer_id) values (m2, prog2, cust) returning id into card2;
  insert into public.coupons (merchant_id, name, code, kind, value, status) values (m1, 'Anniversaire', 'ANNIV-' || upper(substr(ua::text, 1, 6)), 'percent', 20, 'active') returning id into cp;
  insert into public.coupons (merchant_id, name, code, kind, value, status) values (m1, 'En pause', 'PAUSE-' || upper(substr(ua::text, 1, 6)), 'percent', 10, 'paused') returning id into cp_off;

  -- staff cannot call it: only the campaign worker (service role) may
  begin
    perform public.issue_campaign_coupon(gen_random_uuid(), card, 7);
  exception when insufficient_privilege then denied := true;
  end;
  assert denied, 'FAIL: authenticated may issue campaign coupons';

  perform set_config('role', 'service_role', true);
  insert into public.campaigns (merchant_id, name, channel, status, content, coupon_id) values (m1, 'Anniversaire · 11/12', 'wallet', 'sending', '{"body":"x"}', cp) returning id into camp;
  insert into public.campaigns (merchant_id, name, channel, status, content, coupon_id) values (m1, 'Pause', 'wallet', 'sending', '{"body":"x"}', cp_off) returning id into camp_off;
  insert into public.campaigns (merchant_id, name, channel, status, content) values (m1, 'Sans coupon', 'wallet', 'sending', '{"body":"x"}') returning id into camp_none;

  r := public.issue_campaign_coupon(camp, card, 7);
  assert (r ->> 'ok')::boolean and r ->> 'serial' ~ '^C[A-Z2-9]{9}$' and r ? 'token', 'FAIL: issue ' || r;
  ic := (r ->> 'id')::uuid;
  assert (select expires_at from public.issued_coupons where id = ic) between now() + interval '6 days' and now() + interval '8 days', 'FAIL: 7-day validity';
  assert (select campaign_id = camp and issued_by is null and status = 'active' from public.issued_coupons where id = ic), 'FAIL: row';

  -- a retried batch gets the same coupon back, never a second one
  r := public.issue_campaign_coupon(camp, card, 7);
  assert (r ->> 'existing')::boolean and (r ->> 'id')::uuid = ic, 'FAIL: retry made a new coupon ' || r;
  assert (select count(*) from public.issued_coupons where campaign_id = camp) = 1, 'FAIL: duplicate copy';

  r := public.issue_campaign_coupon(camp_off, card, 7);
  assert r ->> 'error' = 'coupon_inactive', 'FAIL: paused coupon given ' || r;
  r := public.issue_campaign_coupon(camp_none, card, 7);
  assert r ->> 'error' = 'no_coupon', 'FAIL: campaign without coupon ' || r;
  r := public.issue_campaign_coupon(camp, card2, 7);
  assert r ->> 'error' = 'card_not_found', 'FAIL: another merchant''s card ' || r;
  raise exception 'ALL_TESTS_PASSED';
end $$;
