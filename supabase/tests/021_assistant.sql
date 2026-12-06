-- AI assistant: members read only their own conversations; the page token column is never readable;
-- clients cannot write; the monthly reply cap holds.
do $$
declare u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid(); m1 uuid; m2 uuid; ch uuid; cv uuid; n int;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at, email_confirmed_at) values
    (u1, 'as1-' || u1 || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now(), now()),
    (u2, 'as2-' || u2 || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Assistant Un', 'as-un-' || substr(u1::text, 1, 6));
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  m2 := public.create_merchant('Assistant Deux', 'as-deux-' || substr(u2::text, 1, 6));

  perform set_config('role', 'postgres', true);
  insert into public.assistant_settings (merchant_id, enabled, monthly_reply_cap) values (m1, true, 2);
  insert into public.social_channels (merchant_id, platform, external_id, page_id, name, token_ciphertext)
    values (m1, 'facebook', 'pg-' || m1, 'pg-' || m1, 'Page Un', 'v1.secret') returning id into ch;
  insert into public.conversations (merchant_id, channel_id, platform, external_user_id) values (m1, ch, 'facebook', 'psid-1') returning id into cv;
  insert into public.conversation_messages (conversation_id, merchant_id, direction, author, body) values (cv, m1, 'in', 'customer', 'Bonjour');

  -- owner of m1 reads its conversation; owner of m2 sees nothing
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
  select count(*) into n from public.conversation_messages; assert n = 1, 'FAIL: member reads its messages';
  select count(*) into n from public.social_channels where name = 'Page Un'; assert n = 1, 'FAIL: member reads its channel';
  begin
    perform token_ciphertext from public.social_channels;
    raise exception 'FAIL: token column readable';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.conversations set status = 'human' where id = cv;
    raise exception 'FAIL: client wrote a conversation';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.assistant_take_reply(m1, 0, 0);
    raise exception 'FAIL: client consumed a reply';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', u2, 'role', 'authenticated')::text, true);
  select count(*) into n from public.conversations; assert n = 0, 'FAIL: other merchant reads conversations';

  -- the cap: 2 replies then stop
  perform set_config('role', 'postgres', true);
  assert public.assistant_take_reply(m1, 10, 5), 'FAIL: reply 1';
  assert public.assistant_take_reply(m1, 10, 5), 'FAIL: reply 2';
  assert not public.assistant_take_reply(m1, 10, 5), 'FAIL: cap not enforced';
  assert not public.assistant_take_reply(m2, 0, 0), 'FAIL: no settings = no replies';
  raise exception 'ALL_TESTS_PASSED';
end $$;
