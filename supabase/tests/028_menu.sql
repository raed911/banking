-- Menu: dishes with sizes/extras priced by the database, orders from a table, waiter calls, bills, isolation.
do $$
declare ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); m1 uuid; slug1 text; r jsonb; oid uuid; oid2 uuid; n int; k int;
  pizza_opts jsonb := '[{"id":"size","title":{"fr":"Taille"},"min":1,"max":1,"choices":[
      {"id":"m","name":{"fr":"Moyenne"},"price":0,"default":true},{"id":"l","name":{"fr":"Grande"},"price":9000}]},
    {"id":"extras","title":{"fr":"Suppléments"},"min":0,"max":2,"choices":[
      {"id":"burrata","name":{"fr":"Burrata"},"price":8000},{"id":"mush","name":{"fr":"Champignons"},"price":2000},{"id":"olives","name":{"fr":"Olives"},"price":1500}]}]';
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (ua, 'menu-a-' || ua || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (ub, 'menu-b-' || ub || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  slug1 := 'menu-a-' || substr(ua::text, 1, 8);
  m1 := public.create_merchant('Menu A', slug1);

  -- the owner sets up the menu directly (RLS: settings.manage)
  insert into public.menu_settings (merchant_id, name, theme) values (m1, '{"fr":"Chez A"}', 'trattoria');
  insert into public.menu_tables (merchant_id, number) values (m1, 1), (m1, 2);
  insert into public.menu_tables (merchant_id, number, active) values (m1, 3, false);
  insert into public.menu_dishes (merchant_id, key, category, name, price_millimes, options, sort)
  values (m1, 'pizza', 'mains', '{"fr":"Pizza"}', 30000, pizza_opts, 1),
         (m1, 'tea', 'drinks', '{"fr":"Thé","ar":"تاي"}', 4500, '[]', 2);
  insert into public.menu_dishes (merchant_id, key, category, name, price_millimes, available) values (m1, 'gone', 'desserts', '{"fr":"Plus là"}', 1000, false);

  -- malformed options, names and links are refused by the database
  begin
    insert into public.menu_dishes (merchant_id, key, category, name, price_millimes, options)
    values (m1, 'bad', 'mains', '{"fr":"X"}', 1000, '[{"id":"size","title":{"fr":"T"},"min":2,"max":1,"choices":[{"id":"a","name":{"fr":"A"},"price":0}]}]');
    raise exception 'FAIL: min > max accepted';
  exception when check_violation then null; end;
  begin
    insert into public.menu_dishes (merchant_id, key, category, name, price_millimes, options)
    values (m1, 'bad', 'mains', '{"fr":"X"}', 1000, '[{"id":"s","title":{"fr":"T"},"min":0,"max":1,"choices":[{"id":"a","name":{"fr":"A"},"price":1.5}]}]');
    raise exception 'FAIL: fractional millimes accepted';
  exception when check_violation then null; end;
  begin
    insert into public.menu_dishes (merchant_id, key, category, name, price_millimes) values (m1, 'bad', 'mains', '{"de":"X"}', 1000);
    raise exception 'FAIL: unknown language accepted';
  exception when check_violation then null; end;
  begin
    insert into public.menu_dishes (merchant_id, key, category, name, price_millimes, image_url) values (m1, 'bad', 'mains', '{"fr":"X"}', 1000, 'javascript:alert(1)');
    raise exception 'FAIL: non-https link accepted';
  exception when check_violation then null; end;

  -- guests never call the order functions directly (only the server, after rate limiting)
  begin
    r := public.menu_place_order(slug1, 1, '[{"key":"tea","qty":1}]');
    raise exception 'FAIL: authenticated can place orders';
  exception when insufficient_privilege then null; end;
  perform set_config('role', 'anon', true);
  begin
    r := public.menu_place_order(slug1, 1, '[{"key":"tea","qty":1}]');
    raise exception 'FAIL: anon can place orders';
  exception when insufficient_privilege then null; end;
  begin
    perform count(*) from public.menu_dishes;
    raise exception 'FAIL: anon reads dishes';
  exception when insufficient_privilege then null; end;

  perform set_config('role', 'service_role', true);
  r := public.menu_public(slug1);
  assert r -> 'settings' ->> 'theme' = 'trattoria' and jsonb_array_length(r -> 'dishes') = 2 and (r -> 'settings' ->> 'ordering')::boolean
     and r -> 'tables' = '[1,2]'::jsonb, 'FAIL: public menu ' || r;

  -- prices come from the database: large (+9) with burrata (+8) × 2, then a tea; the phone's "price" is ignored
  r := public.menu_place_order(slug1, 1, '[{"key":"pizza","qty":2,"opts":["size:l","extras:burrata"],"price":1},{"key":"tea","qty":1}]', 'Sans oignon', 'ar');
  assert (r ->> 'ok')::boolean and (r ->> 'total_millimes')::bigint = 98500 and (r ->> 'number')::int = 101, 'FAIL: order ' || r;
  oid := (r ->> 'id')::uuid;
  assert (select count(*) from public.menu_order_items where order_id = oid) = 2, 'FAIL: items not stored';
  assert (select unit_price_millimes from public.menu_order_items where order_id = oid and dish_key = 'pizza') = 47000, 'FAIL: unit price';
  assert (select jsonb_array_length(options) from public.menu_order_items where order_id = oid and dish_key = 'pizza') = 2, 'FAIL: options not kept';
  assert (select lang from public.menu_orders where id = oid) = 'ar', 'FAIL: lang';
  -- a required group left empty gets its default; an unknown option is ignored
  r := public.menu_place_order(slug1, 2, '[{"key":"pizza","qty":1,"opts":["size:xxl"]}]');
  assert (r ->> 'ok')::boolean and (r ->> 'total_millimes')::bigint = 30000 and (r ->> 'number')::int = 102, 'FAIL: default size ' || r;
  oid2 := (r ->> 'id')::uuid;
  assert (select options -> 0 -> 'name' ->> 'fr' from public.menu_order_items where order_id = oid2) = 'Moyenne', 'FAIL: default not recorded';
  -- refused: too many extras, unavailable dish, unknown / inactive table, empty order, quantity capped at 20
  r := public.menu_place_order(slug1, 1, '[{"key":"pizza","qty":1,"opts":["extras:burrata","extras:mush","extras:olives"]}]');
  assert r ->> 'error' = 'too_many_choices', 'FAIL: too many extras ' || r;
  r := public.menu_place_order(slug1, 1, '[{"key":"gone","qty":1}]');
  assert r ->> 'error' = 'dish_unavailable', 'FAIL: unavailable dish ' || r;
  r := public.menu_place_order(slug1, 9, '[{"key":"tea","qty":1}]');
  assert r ->> 'error' = 'invalid_table', 'FAIL: unknown table ' || r;
  r := public.menu_place_order(slug1, 3, '[{"key":"tea","qty":1}]');
  assert r ->> 'error' = 'invalid_table', 'FAIL: inactive table ' || r;
  r := public.menu_place_order(slug1, 1, '[]');
  assert r ->> 'error' = 'invalid_items', 'FAIL: empty order ' || r;
  r := public.menu_place_order(slug1, 2, '[{"key":"tea","qty":500}]');
  assert (r ->> 'total_millimes')::bigint = 90000, 'FAIL: qty not capped ' || r;
  r := public.menu_place_order('nope-nope', 1, '[{"key":"tea","qty":1}]');
  assert r ->> 'error' = 'not_found', 'FAIL: unknown business ' || r;

  r := public.menu_order_status(oid);
  assert r ->> 'status' = 'new' and (r ->> 'number')::int = 101, 'FAIL: status ' || r;

  -- waiter calls: repeated taps keep one open call
  r := public.menu_call_staff(slug1, 1, 'waiter');
  r := public.menu_call_staff(slug1, 1, 'waiter');
  r := public.menu_call_staff(slug1, 1, 'bill');
  assert (r ->> 'ok')::boolean, 'FAIL: call ' || r;
  assert (select count(*) from public.menu_calls where merchant_id = m1 and not done) = 2, 'FAIL: calls not deduplicated';
  r := public.menu_call_staff(slug1, 1, 'dance');
  assert r ->> 'error' = 'validation', 'FAIL: unknown call kind ' || r;

  -- the staff move the order along; no going back; another business can do nothing
  perform set_config('role', 'authenticated', true);
  r := public.menu_set_order_status(oid, 'confirmed');
  assert (r ->> 'ok')::boolean and (select confirmed_at is not null from public.menu_orders where id = oid), 'FAIL: confirm ' || r;
  r := public.menu_set_order_status(oid, 'new');
  assert r ->> 'error' = 'backwards', 'FAIL: backwards ' || r;
  r := public.menu_set_order_status(oid, 'preparing');
  r := public.menu_set_order_status(oid, 'served');
  r := public.menu_set_order_status(oid, 'cancelled');
  assert r ->> 'error' = 'already_served', 'FAIL: cancelled after serving ' || r;
  begin
    update public.menu_orders set total_millimes = 0 where id = oid;
    raise exception 'FAIL: orders writable';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  perform public.create_merchant('Menu B', 'menu-b-' || substr(ub::text, 1, 8));
  select count(*) into n from public.menu_orders where merchant_id = m1;
  assert n = 0, 'FAIL: B sees A orders';
  select count(*) into n from public.menu_dishes where merchant_id = m1;
  assert n = 0, 'FAIL: B sees A dishes';
  r := public.menu_set_order_status(oid2, 'confirmed');
  assert r ->> 'error' = 'forbidden', 'FAIL: B moved A order';
  r := public.menu_pay_table(m1, 1);
  assert r ->> 'error' = 'forbidden', 'FAIL: B paid A table';
  begin
    insert into public.menu_dishes (merchant_id, key, category, name, price_millimes) values (m1, 'hack', 'mains', '{"fr":"Hack"}', 0);
    raise exception 'FAIL: B wrote A menu';
  exception when insufficient_privilege then null; end;

  -- the table pays: its open orders are paid, its calls closed; other tables untouched
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  r := public.menu_pay_table(m1, 1);
  assert (r ->> 'orders')::int = 1 and (r ->> 'total_millimes')::bigint = 98500, 'FAIL: pay ' || r;
  assert (select status from public.menu_orders where id = oid) = 'paid', 'FAIL: not paid';
  assert (select status from public.menu_orders where id = oid2) = 'new', 'FAIL: other table paid';
  assert not exists (select 1 from public.menu_calls where merchant_id = m1 and table_no = 1 and not done), 'FAIL: calls left open';

  -- abuse guard: at most 8 orders a table in 10 minutes
  perform set_config('role', 'service_role', true);
  for k in 1..8 loop r := public.menu_place_order(slug1, 2, '[{"key":"tea","qty":1}]'); end loop;
  assert r ->> 'error' = 'too_many', 'FAIL: no per-table limit ' || r;

  -- ordering switched off: the menu stays readable, orders and calls are refused
  perform set_config('role', 'postgres', true);
  update public.menu_settings set ordering_enabled = false where merchant_id = m1;
  perform set_config('role', 'service_role', true);
  assert not (public.menu_public(slug1) -> 'settings' ->> 'ordering')::boolean, 'FAIL: ordering flag';
  r := public.menu_place_order(slug1, 1, '[{"key":"tea","qty":1}]');
  assert r ->> 'error' = 'ordering_closed', 'FAIL: closed ordering ' || r;
  r := public.menu_call_staff(slug1, 1, 'waiter');
  assert r ->> 'error' = 'ordering_closed', 'FAIL: closed calls ' || r;
  perform set_config('role', 'postgres', true);
  update public.menu_settings set enabled = false where merchant_id = m1;
  assert public.menu_public(slug1) is null, 'FAIL: offline menu visible';
  raise exception 'ALL_TESTS_PASSED';
end $$;
