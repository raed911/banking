-- Email audiences: only customers with an email, marketing consent and not unsubscribed.
do $$
declare ua uuid := gen_random_uuid(); m1 uuid; r jsonb;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (ua, 'em-a-' || ua || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Email A', 'email-a-' || substr(ua::text, 1, 8));
  insert into public.customers (merchant_id, first_name, email, marketing_consent) values
    (m1, 'Ok', 'ok@example.com', true), (m1, 'NoConsent', 'nc@example.com', false), (m1, 'NoEmail', null, true);
  perform set_config('role', 'postgres', true);
  insert into public.customers (merchant_id, first_name, email, marketing_consent, email_unsubscribed_at) values (m1, 'Unsub', 'un@example.com', true, now());
  perform set_config('role', 'authenticated', true);
  r := public.campaign_audience_count(m1, '{"type":"all"}'::jsonb, 'email');
  assert (r ->> 'eligible')::int = 1, 'FAIL: email audience ' || r::text;
  raise exception 'ALL_TESTS_PASSED';
end $$;
