-- Reviews: public page/Google click/private feedback RPCs, RLS isolation, hourly review requests.
do $$
declare ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); m1 uuid; m2 uuid; prog uuid;
  c1 uuid; c2 uuid; c3 uuid; c4 uuid; k1 uuid; k2 uuid; k3 uuid; k4 uuid; tok text; r jsonb; url text; t uuid; aid uuid; cid uuid;
  now0 timestamptz := now();
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (ua, 'rv-' || ua || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (ub, 'rv-' || ub || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  m2 := public.create_merchant('Review B', 'review-b-' || substr(ub::text, 1, 8));
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Review A', 'review-a-' || substr(ua::text, 1, 8));
  insert into public.loyalty_programs (merchant_id, name, type, status, stamps_required, cooldown_minutes, max_earn_per_day)
  values (m1, 'Carte', 'stamps', 'active', 10, 0, 10) returning id into prog;
  insert into public.customers (merchant_id, first_name, phone) values (m1, 'Amel', '+21622100001') returning id into c1;
  insert into public.customers (merchant_id, first_name, phone) values (m1, 'Sami', '+21622100002') returning id into c2;
  insert into public.customers (merchant_id, first_name, phone) values (m1, 'Hela', '+21622100003') returning id into c3;
  insert into public.customers (merchant_id, first_name, phone) values (m1, 'Yassine', '+21622100004') returning id into c4;
  insert into public.loyalty_cards (merchant_id, program_id, customer_id) values (m1, prog, c1) returning id into k1;
  insert into public.loyalty_cards (merchant_id, program_id, customer_id) values (m1, prog, c2) returning id into k2;
  insert into public.loyalty_cards (merchant_id, program_id, customer_id) values (m1, prog, c3) returning id into k3;
  insert into public.loyalty_cards (merchant_id, program_id, customer_id) values (m1, prog, c4) returning id into k4;
  perform set_config('role', 'postgres', true);
  select public_token into tok from public.loyalty_cards where id = k1;

  -- Public RPCs run as anon.
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  r := public.review_page(tok, null);
  assert (r ->> 'ok')::boolean and r ->> 'name' = 'Review A' and r ->> 'source' = 'card' and not (r ->> 'has_google')::boolean, 'FAIL: review_page card ' || r;
  r := public.review_page(null, m1);
  assert r ->> 'source' = 'qr', 'FAIL: review_page qr ' || coalesce(r::text, 'null');
  assert public.review_page('nope', null) is null, 'FAIL: unknown token must give nothing';
  assert public.review_google(tok, null) is null, 'FAIL: no review_url = no link';

  perform set_config('role', 'postgres', true);
  update public.merchants set review_url = 'https://g.page/r/test/review' where id = m1;
  perform set_config('role', 'anon', true);
  url := public.review_google(tok, null);
  assert url = 'https://g.page/r/test/review', 'FAIL: google link ' || coalesce(url, 'null');
  perform public.review_google(tok, null); -- deduped within the hour
  perform public.review_google(null, m1);  -- QR clicks are logged
  perform set_config('role', 'postgres', true);
  assert (select count(*) from public.review_clicks where merchant_id = m1) = 2, 'FAIL: click dedupe';
  assert (select count(*) from public.review_clicks where merchant_id = m1 and customer_id = c1) = 1, 'FAIL: click customer';

  perform set_config('role', 'anon', true);
  r := public.submit_feedback(tok, null, 6, 'x', null);
  assert r ->> 'error' = 'validation', 'FAIL: rating 6 ' || r;
  r := public.submit_feedback(tok, null, null, '   ', null);
  assert r ->> 'error' = 'validation', 'FAIL: blank message ' || r;
  r := public.submit_feedback('nope', null, 4, 'Bien', null);
  assert r ->> 'error' = 'not_found', 'FAIL: bad token ' || r;
  r := public.submit_feedback(tok, null, 2, '  Attente trop longue  ', null);
  assert (r ->> 'ok')::boolean, 'FAIL: feedback 1 ' || r;
  r := public.submit_feedback(tok, null, null, 'Deux', null);
  r := public.submit_feedback(tok, null, null, 'Trois', null);
  assert (r ->> 'ok')::boolean, 'FAIL: feedback 3 ' || r;
  r := public.submit_feedback(tok, null, null, 'Quatre', null);
  assert r ->> 'error' = 'too_many', 'FAIL: card rate limit ' || r;
  r := public.submit_feedback(null, m1, 5, 'Super accueil', '+216 22 000 000');
  assert (r ->> 'ok')::boolean, 'FAIL: qr feedback ' || r;
  begin
    insert into public.customer_feedback (merchant_id, message) values (m1, 'direct');
    raise exception 'FAIL: anon inserted feedback';
  exception when insufficient_privilege then null; end;

  perform set_config('role', 'postgres', true);
  assert (select message from public.customer_feedback where card_id = k1 and rating = 2) = 'Attente trop longue', 'FAIL: message trimmed';
  assert (select customer_id from public.customer_feedback where card_id = k1 limit 1) = c1, 'FAIL: feedback customer';
  assert (select contact from public.customer_feedback where source = 'qr' and merchant_id = m1) = '+216 22 000 000', 'FAIL: qr contact';
  assert (select count(*) from public.notifications where merchant_id = m1 and type = 'feedback.new') = 4, 'FAIL: notifications';

  -- RLS: owner sees and handles, other merchant sees nothing.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  assert (select count(*) from public.customer_feedback) = 0, 'FAIL: B sees A feedback';
  assert (select count(*) from public.review_clicks) = 0, 'FAIL: B sees A clicks';
  update public.customer_feedback set status = 'handled' where merchant_id = m1;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  assert (select count(*) from public.customer_feedback where status = 'new') = 4, 'FAIL: B updated A feedback';
  assert (select count(*) from public.review_clicks) = 2, 'FAIL: A clicks';
  update public.customer_feedback set status = 'handled' where source = 'qr';
  assert (select count(*) from public.customer_feedback where status = 'handled') = 1, 'FAIL: A handle';
  begin
    update public.customer_feedback set message = 'edited';
    raise exception 'FAIL: message editable';
  exception when insufficient_privilege then null; end;
  insert into public.automations (merchant_id, kind, enabled, channel, cooldown_days, delay_minutes, message)
  values (m1, 'review', true, 'wallet', 30, 120, 'Merci {prenom} ! Votre avis : {avis}') returning id into aid;

  -- Review requests: c1 visited 2.5 h ago with a pass (asked), c2 same but reversed, c3 no pass, c4 visited 5 h ago.
  perform set_config('role', 'postgres', true);
  update public.automations set created_at = now0 - interval '1 day' where id = aid;
  insert into public.wallet_passes (merchant_id, card_id, platform, serial_number) values
    (m1, k1, 'google', 'rv-' || k1), (m1, k2, 'google', 'rv-' || k2), (m1, k4, 'apple', 'rv-' || k4);
  insert into public.loyalty_transactions (merchant_id, card_id, customer_id, program_id, kind, amount, balance_after, idempotency_key, created_at)
  values (m1, k1, c1, prog, 'earn', 1, 1, 'rv-1', now0 - interval '150 minutes');
  insert into public.loyalty_transactions (merchant_id, card_id, customer_id, program_id, kind, amount, balance_after, idempotency_key, created_at)
  values (m1, k2, c2, prog, 'earn', 1, 1, 'rv-2', now0 - interval '150 minutes') returning id into t;
  insert into public.loyalty_transactions (merchant_id, card_id, customer_id, program_id, kind, amount, balance_after, idempotency_key, reversed_transaction_id, created_at)
  values (m1, k2, c2, prog, 'reverse', -1, 0, 'rv-rev', t, now0 - interval '140 minutes');
  insert into public.loyalty_transactions (merchant_id, card_id, customer_id, program_id, kind, amount, balance_after, idempotency_key, created_at)
  values (m1, k3, c3, prog, 'earn', 1, 1, 'rv-3', now0 - interval '150 minutes');
  insert into public.loyalty_transactions (merchant_id, card_id, customer_id, program_id, kind, amount, balance_after, idempotency_key, created_at)
  values (m1, k4, c4, prog, 'earn', 1, 1, 'rv-4', now0 - interval '6 hours');

  r := private.run_review_requests(now0);
  select id into cid from public.campaigns where automation_id = aid;
  assert cid is not null, 'FAIL: no review campaign ' || r;
  assert (select channel from public.campaigns where id = cid) = 'wallet', 'FAIL: review channel';
  assert (select array_agg(customer_id) from public.campaign_deliveries where campaign_id = cid) = array[c1], 'FAIL: review recipients';
  assert exists (select 1 from private.job_queue where kind = 'campaign.send' and payload ->> 'campaign_id' = cid::text), 'FAIL: job not enqueued';

  -- Cooldown: an immediate rerun or a new visit by c1 does not ask again.
  r := private.run_review_requests(now0);
  assert (r ->> 'recipients')::int = 0, 'FAIL: rerun asked again';
  insert into public.loyalty_transactions (merchant_id, card_id, customer_id, program_id, kind, amount, balance_after, idempotency_key, created_at)
  values (m1, k1, c1, prog, 'earn', 1, 1, 'rv-5', now0 - interval '30 minutes');
  r := private.run_review_requests(now0 + interval '2 hours');
  assert (r ->> 'recipients')::int = 0, 'FAIL: cooldown ignored ' || r;
  assert (select count(*) from public.campaigns where automation_id = aid) = 1, 'FAIL: empty campaign kept';

  -- No Google link = no requests.
  update public.merchants set review_url = null where id = m1;
  insert into public.loyalty_transactions (merchant_id, card_id, customer_id, program_id, kind, amount, balance_after, idempotency_key, created_at)
  values (m1, k4, c4, prog, 'earn', 1, 1, 'rv-6', now0 + interval '1 hour');
  r := private.run_review_requests(now0 + interval '3 hours 30 minutes');
  assert (r ->> 'recipients')::int = 0, 'FAIL: requests without review_url';

  -- Delay 0 = right after the visit (next minute's run).
  update public.merchants set review_url = 'https://g.page/r/test/review' where id = m1;
  update public.automations set delay_minutes = 0 where id = aid;
  r := private.run_review_requests(now0 + interval '1 hour 1 minute');
  assert (r ->> 'recipients')::int = 1, 'FAIL: immediate request ' || r;
  assert exists (select 1 from public.campaign_deliveries d join public.campaigns x on x.id = d.campaign_id where x.automation_id = aid and d.customer_id = c4), 'FAIL: c4 not asked';

  -- Daily automations ignore the review kind.
  update public.automations set last_run_at = null where id = aid;
  perform private.run_automations();
  assert (select count(*) from public.campaigns where automation_id = aid) = 2, 'FAIL: daily run picked review';

  raise exception 'ALL_TESTS_PASSED';
end $$;
