-- The studio bucket is private and no signed-in user (merchant, staff, even an admin's browser) can list or read it.
do $$
declare ua uuid := gen_random_uuid(); n int;
begin
  if not exists (select 1 from storage.buckets where id = 'studio' and public = false) then raise exception 'studio bucket missing or public'; end if;
  if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and (coalesce(qual, '') || coalesce(with_check, '')) like '%studio%') then
    raise exception 'studio bucket must have no storage.objects policy';
  end if;

  insert into storage.objects (bucket_id, name, metadata) values ('studio', 'in/test-' || ua || '.mp4', '{"size": 1, "mimetype": "video/mp4"}');
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (ua, 'st-' || ua || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  select count(*) into n from storage.objects where bucket_id = 'studio';
  if n <> 0 then raise exception 'authenticated user can see studio objects (%)', n; end if;
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  select count(*) into n from storage.objects where bucket_id = 'studio';
  if n <> 0 then raise exception 'anon can see studio objects (%)', n; end if;

  raise exception 'ALL_TESTS_PASSED';
end $$;
