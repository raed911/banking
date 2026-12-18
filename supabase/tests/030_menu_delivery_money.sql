-- Menu online, delivery money (0096, owner's rules): a delivered order's fee is all the driver's; a failed one pays no fee and
-- the restaurant gives the driver half of it on top of the food refund; delivery prices start empty and must be filled before
-- delivery can be switched on. (Replays 029's flow.)
do $$
declare ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); m1 uuid; slug1 text; r jsonb; v_role uuid;
  od uuid; op uuid; ofl uuid; tok text; n int; v_month date := (now() at time zone 'Africa/Tunis')::date;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (ua, 'online-a-' || ua || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (ub, 'online-b-' || ub || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (uc, 'online-c-' || uc || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  slug1 := 'online-a-' || substr(ua::text, 1, 8);
  m1 := public.create_merchant('Online A', slug1);
  insert into public.menu_settings (merchant_id, name) values (m1, '{"fr":"Chez A"}');
  insert into public.menu_dishes (merchant_id, key, category, name, price_millimes) values
    (m1, 'pizza', 'mains', '{"fr":"Pizza"}', 20000), (m1, 'tea', 'drinks', '{"fr":"Thé"}', 3000);

  -- delivery prices start empty: no delivery until the restaurant fills them in
  assert (select row(delivery_base_fee_millimes, delivery_base_km, delivery_per_km_millimes)::text from public.menu_settings where merchant_id = m1) = '(,,)',
    'FAIL: fee fields not empty';
  r := public.menu_save_online_settings(m1, '{"online_enabled":true,"pickup_enabled":true,"delivery_enabled":true,"store_lat":36.8065,"store_lng":10.1815}');
  assert r ->> 'error' = 'delivery_fees_required', 'FAIL: delivery without prices ' || r::text;
  r := public.menu_save_online_settings(m1, '{"online_enabled":true,"pickup_enabled":true,"delivery_enabled":true,"store_lat":36.8065,"store_lng":10.1815,"base_fee":3000,"base_km":3}');
  assert r ->> 'error' = 'delivery_fees_required', 'FAIL: delivery without per km ' || r::text;
  r := public.menu_save_online_settings(m1, '{"online_enabled":true,"pickup_enabled":true,"delivery_enabled":false,"store_lat":36.8065,"store_lng":10.1815}');
  assert (r ->> 'ok')::boolean, 'FAIL: pickup only without prices ' || r::text;
  perform set_config('role', 'service_role', true);
  r := public.menu_public(slug1);
  assert (r -> 'online' ->> 'delivery')::boolean = false and (r -> 'online' ->> 'pickup')::boolean, 'FAIL: public delivery without prices ' || r::text;
  perform set_config('role', 'authenticated', true);

  -- delivery needs the restaurant's pin; then the "Livreur" role exists
  r := public.menu_save_online_settings(m1, '{"online_enabled":true,"pickup_enabled":true,"delivery_enabled":true}');
  assert r ->> 'error' = 'store_location_required', 'FAIL: delivery without pin ' || r::text;
  r := public.menu_save_online_settings(m1, '{"online_enabled":true,"pickup_enabled":true,"delivery_enabled":true,"store_lat":36.8065,"store_lng":10.1815,
    "base_fee":3000,"base_km":3,"per_km":500,"max_km":10,"min_order":5000,"contact_phone":"+21671000000"}');
  assert (r ->> 'ok')::boolean, 'FAIL: settings ' || r::text;
  select id into v_role from public.roles where merchant_id = m1 and key = 'driver';
  assert v_role is not null and (select permissions from public.roles where id = v_role) = array['deliveries.drive'], 'FAIL: driver role';
  r := public.menu_save_online_settings(m1, '{"online_enabled":true,"pickup_enabled":true,"delivery_enabled":true,"store_lat":36.8065,"store_lng":10.1815,"base_fee":3000,"base_km":3,"per_km":500,"max_km":99}');
  assert r ->> 'error' = 'validation', 'FAIL: radius above 50 km accepted ' || r::text;

  perform set_config('role', 'postgres', true);
  insert into public.merchant_members (merchant_id, user_id, role_id, status) values (m1, uc, v_role, 'active');

  -- guests never call these functions directly
  perform set_config('role', 'anon', true);
  begin
    r := public.menu_place_online_order(slug1, 'pickup', '[{"key":"tea","qty":2}]', 'X', '+21620000000');
    raise exception 'FAIL: anon can order online';
  exception when insufficient_privilege then null; end;
  begin
    r := public.menu_track(repeat('a', 32));
    raise exception 'FAIL: anon can track';
  exception when insufficient_privilege then null; end;

  perform set_config('role', 'service_role', true);
  r := public.menu_public(slug1);
  assert (r -> 'online' ->> 'enabled')::boolean and (r -> 'online' ->> 'delivery')::boolean and r -> 'online' ->> 'phone' = '+21671000000', 'FAIL: public online ' || r::text;

  -- fee: ~8 km straight north → 10.4 km by road → 3 + 0.5 × 7.4 = 6.7 DT
  r := public.menu_delivery_quote(slug1, 36.8784, 10.1815);
  assert (r ->> 'ok')::boolean and (r ->> 'km')::numeric = 10.4 and (r ->> 'fee')::bigint = 6700, 'FAIL: quote ' || r::text;
  r := public.menu_delivery_quote(slug1, 36.8100, 10.1815);
  assert (r ->> 'fee')::bigint = 3000, 'FAIL: base fee ' || r::text;
  r := public.menu_delivery_quote(slug1, 37.0000, 10.1815);
  assert r ->> 'error' = 'out_of_zone', 'FAIL: out of zone ' || r::text;

  -- minimum order, location required, phone format
  r := public.menu_place_online_order(slug1, 'pickup', '[{"key":"tea","qty":1}]', 'Sami', '+21620000000');
  assert r ->> 'error' = 'min_order', 'FAIL: min order ' || r::text;
  r := public.menu_place_online_order(slug1, 'delivery', '[{"key":"pizza","qty":1}]', 'Sami', '+21620000000');
  assert r ->> 'error' = 'location_required', 'FAIL: location ' || r::text;
  r := public.menu_place_online_order(slug1, 'pickup', '[{"key":"pizza","qty":1}]', 'Sami', '20000000');
  assert r ->> 'error' = 'validation', 'FAIL: raw phone accepted ' || r::text;

  -- a delivery: the fee is the server's, whatever the phone thinks
  r := public.menu_place_online_order(slug1, 'delivery', '[{"key":"pizza","qty":2,"price":1},{"key":"tea","qty":1}]', 'Sami', '+21620000000',
    36.8784, 10.1815, 'Rue 1', '2e étage', 'Test', 'fr');
  assert (r ->> 'ok')::boolean and (r ->> 'food')::bigint = 43000 and (r ->> 'fee')::bigint = 6700 and (r ->> 'total')::bigint = 49700, 'FAIL: delivery order ' || r::text;
  od := (r ->> 'id')::uuid; tok := r ->> 'token';
  assert tok ~ '^[a-f0-9]{32}$', 'FAIL: token';
  r := public.menu_place_online_order(slug1, 'pickup', '[{"key":"pizza","qty":1}]', 'Leila', '+21621000000');
  assert (r ->> 'ok')::boolean and (r ->> 'fee')::bigint = 0 and (r ->> 'total')::bigint = 20000, 'FAIL: pickup order ' || r::text;
  op := (r ->> 'id')::uuid;
  r := public.menu_place_online_order(slug1, 'delivery', '[{"key":"pizza","qty":1}]', 'Hedi', '+21622000000', 36.8100, 10.1815);
  ofl := (r ->> 'id')::uuid;
  r := public.menu_track(tok);
  assert r ->> 'status' = 'new' and r ->> 'kind' = 'delivery' and (r ->> 'total')::bigint = 49700 and r -> 'driver' = 'null'::jsonb, 'FAIL: track ' || r::text;
  assert public.menu_track(repeat('0', 32)) is null, 'FAIL: unknown token';

  -- per phone: at most 3 open orders at one restaurant
  r := public.menu_place_online_order(slug1, 'pickup', '[{"key":"pizza","qty":1}]', 'Sami', '+21620000000');
  r := public.menu_place_online_order(slug1, 'pickup', '[{"key":"pizza","qty":1}]', 'Sami', '+21620000000');
  r := public.menu_place_online_order(slug1, 'pickup', '[{"key":"pizza","qty":1}]', 'Sami', '+21620000000');
  assert r ->> 'error' = 'too_many_phone', 'FAIL: per phone limit ' || r::text;

  -- the restaurant: accept, no going out without a driver, table functions refuse online orders
  perform set_config('role', 'authenticated', true);
  r := public.menu_set_order_status(od, 'confirmed');
  assert r ->> 'error' = 'wrong_kind', 'FAIL: table flow on online order ' || r::text;
  r := public.menu_online_set_status(od, 'accepted');
  assert (r ->> 'ok')::boolean, 'FAIL: accept ' || r::text;
  r := public.menu_online_set_status(od, 'delivered');
  assert r ->> 'error' = 'not_allowed', 'FAIL: skipped to delivered ' || r::text;
  r := public.menu_online_set_status(od, 'out_for_delivery');
  assert r ->> 'error' = 'no_driver', 'FAIL: out without driver ' || r::text;
  r := public.menu_online_set_status(op, 'out_for_delivery');
  r := public.menu_online_set_status(op, 'accepted');
  r := public.menu_online_set_status(op, 'ready');
  r := public.menu_online_set_status(op, 'picked_up');
  assert (r ->> 'ok')::boolean and (select commission_millimes from public.menu_orders where id = op) = 2000, 'FAIL: pickup commission ' || r::text;
  r := public.menu_assign_driver(od, ub);
  assert r ->> 'error' = 'not_a_driver', 'FAIL: stranger as driver ' || r::text;
  r := public.menu_online_set_status(ofl, 'accepted');

  -- the driver: sees only deliveries, claims, pays the restaurant, shares his position, delivers
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  select count(*) into n from public.menu_orders where merchant_id = m1;
  assert n = 0, 'FAIL: driver reads the orders table';
  r := public.menu_driver_board(m1);
  assert (r ->> 'ok')::boolean and jsonb_array_length(r -> 'orders') = 2, 'FAIL: driver board ' || r::text;
  assert (select count(*) from jsonb_array_elements(r -> 'orders') e where e ->> 'id' = od::text and (e ->> 'driver_fee')::bigint = 6700
    and (e ->> 'half_fee')::bigint = 3350) = 1, 'FAIL: driver board fee ' || r::text;
  r := public.menu_online_set_status(od, 'preparing');
  assert r ->> 'error' = 'forbidden', 'FAIL: driver moved like staff ' || r::text;
  r := public.menu_driver_claim(od);
  assert (r ->> 'ok')::boolean, 'FAIL: claim ' || r::text;
  r := public.menu_driver_position(od, 36.81, 10.18);
  assert r ->> 'error' = 'not_active', 'FAIL: position before leaving ' || r::text;
  r := public.menu_driver_set_status(od, 'out_for_delivery');
  assert (r ->> 'ok')::boolean, 'FAIL: out ' || r::text;
  r := public.menu_driver_position(od, 36.84, 10.18, 12);
  assert (r ->> 'ok')::boolean, 'FAIL: position ' || r::text;
  perform set_config('role', 'service_role', true);
  r := public.menu_track(tok);
  assert r ->> 'status' = 'out_for_delivery' and (r -> 'driver' ->> 'lat')::float = 36.84, 'FAIL: customer sees driver ' || r::text;
  perform set_config('role', 'authenticated', true);
  r := public.menu_driver_set_status(od, 'delivered');
  assert (r ->> 'ok')::boolean, 'FAIL: delivered ' || r::text;
  perform set_config('role', 'postgres', true);
  assert (select driver_paid_millimes from public.menu_orders where id = od) = 43000, 'FAIL: driver paid the food';
  assert (select commission_millimes from public.menu_orders where id = od) = 4300 and (select collected_millimes from public.menu_orders where id = od) = 49700,
    'FAIL: delivery commission on food only';
  assert not exists (select 1 from public.menu_driver_positions where order_id = od), 'FAIL: position kept after delivery';
  assert (select row(driver_fee_share_millimes, driver_compensation_millimes)::text from public.menu_orders where id = od) = '(6700,0)',
    'FAIL: delivered fee is the driver''s';
  assert (select row(driver_fee_share_millimes, driver_compensation_millimes)::text from public.menu_orders where id = op) = '(0,0)', 'FAIL: pickup fee share';

  -- a failed delivery: no commission, the food is lost half / half, the driver gets his money back
  perform set_config('role', 'authenticated', true);
  r := public.menu_driver_claim(ofl);
  r := public.menu_driver_set_status(ofl, 'out_for_delivery');
  r := public.menu_driver_set_status(ofl, 'failed');
  assert r ->> 'error' = 'reason_required', 'FAIL: fail without reason ' || r::text;
  r := public.menu_driver_set_status(ofl, 'failed', 'not_paid', 'Client absent');
  assert (r ->> 'ok')::boolean, 'FAIL: failed ' || r::text;
  perform set_config('role', 'postgres', true);
  assert (select row(commission_millimes, failed_loss_millimes, vayro_loss_millimes, merchant_loss_millimes, driver_refund_millimes)::text from public.menu_orders where id = ofl)
    = '(0,20000,10000,10000,20000)', 'FAIL: failed money';
  assert (select row(delivery_fee_millimes, driver_fee_share_millimes, driver_compensation_millimes, collected_millimes)::text from public.menu_orders where id = ofl)
    = '(3000,1500,1500,0)', 'FAIL: failed: restaurant pays the driver half the fee';

  -- statement: commission 2 000 + 4 300, VAYRO's share of the loss 10 000 → net -3 700
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  r := public.menu_online_statement(m1, v_month);
  assert (r ->> 'completed')::int = 2 and (r ->> 'failed')::int = 1 and (r ->> 'commission')::bigint = 6300 and (r ->> 'vayro_loss')::bigint = 10000
     and (r ->> 'net')::bigint = -3700 and jsonb_array_length(r -> 'orders') = 3, 'FAIL: statement ' || r::text;
  assert (r ->> 'driver_fee_share')::bigint = 8200 and (r ->> 'driver_compensation')::bigint = 1500 and (r ->> 'driver_refunds')::bigint = 20000
    and (r ->> 'owed_to_drivers')::bigint = 21500 and (r ->> 'owed_to_drivers_open')::bigint = 21500 and not (r ? 'restaurant_fee_share')
    and (select count(*) from jsonb_array_elements(r -> 'orders') e where (e ->> 'compensation')::bigint = 1500) = 1, 'FAIL: statement driver money ' || r::text;
  r := public.menu_mark_driver_refunded(ofl);
  assert (r ->> 'ok')::boolean, 'FAIL: refund ' || r::text;

  -- another business sees and moves nothing; the driver cannot read the statement
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  perform public.create_merchant('Online B', 'online-b-' || substr(ub::text, 1, 8));
  r := public.menu_online_set_status(ofl, 'accepted');
  assert r ->> 'error' = 'forbidden', 'FAIL: B moved A order';
  r := public.menu_driver_board(m1);
  assert r ->> 'error' = 'forbidden', 'FAIL: B is A driver';
  r := public.menu_online_statement(m1, v_month);
  assert r ->> 'error' = 'forbidden', 'FAIL: B reads A statement';
  begin
    perform public.admin_menu_statements(v_month);
    raise exception 'FAIL: admin statements open';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  r := public.menu_online_statement(m1, v_month);
  assert r ->> 'error' = 'forbidden', 'FAIL: driver reads statement';
  raise exception 'ALL_TESTS_PASSED';
end $$;
