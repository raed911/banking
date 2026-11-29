-- Products & stock: purchase, sale (stock + income), insufficient stock, cancel, invoice numbering, owner only.
do $$
declare ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); m1 uuid; p1 uuid; p2 uuid; r jsonb; s1 uuid; n int;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (ua, 'sk-a-' || ua || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (ub, 'sk-b-' || ub || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Stock A', 'stock-a-' || substr(ua::text, 1, 8));
  insert into public.products (merchant_id, name, sell_price_millimes, low_stock_threshold) values (m1, 'Shampoing', 25000, 2) returning id into p1;
  insert into public.products (merchant_id, name, sell_price_millimes) values (m1, 'Masque', 40000) returning id into p2;

  -- purchase 5 shampoos at 12 TND (to pay) → stock 5, expense 60 TND unpaid, buy price updated
  r := public.record_purchase(p1, 5, 12000, 'Fournisseur X', false, current_date + 10);
  assert (r ->> 'ok')::boolean and (select stock_qty from public.products where id = p1) = 5, 'FAIL: purchase ' || r;
  assert (select buy_price_millimes from public.products where id = p1) = 12000, 'FAIL: buy price';
  assert exists (select 1 from public.finance_entries where merchant_id = m1 and source = 'purchase' and amount_millimes = 60000 and status = 'unpaid'), 'FAIL: purchase expense';

  -- selling more than in stock is refused (nothing recorded)
  r := public.record_sale(m1, jsonb_build_array(jsonb_build_object('product_id', p1, 'qty', 9)));
  assert r ->> 'error' = 'insufficient_stock', 'FAIL: oversell ' || r;
  r := public.record_sale(m1, jsonb_build_array(jsonb_build_object('product_id', p1, 'qty', 3), jsonb_build_object('product_id', p1, 'qty', 3)));
  assert r ->> 'error' = 'insufficient_stock', 'FAIL: same product twice oversold ' || r;
  r := public.record_sale(m1, jsonb_build_array(jsonb_build_object('product_id', p2, 'qty', 1)));
  assert r ->> 'error' = 'insufficient_stock', 'FAIL: masque has no stock';

  -- sale of 3 (one at a discounted price) → stock 2 (low), income 3 items, sequential number
  r := public.record_sale(m1, jsonb_build_array(jsonb_build_object('product_id', p1, 'qty', 2), jsonb_build_object('product_id', p1, 'qty', 1, 'unit_price_millimes', 20000)), 'card', null, 'Mme Ben Salah');
  assert (r ->> 'ok')::boolean and (r ->> 'total')::bigint = 70000 and r ->> 'number' like 'V-%-0001', 'FAIL: sale ' || r;
  s1 := (r ->> 'sale_id')::uuid;
  assert (select stock_qty from public.products where id = p1) = 2, 'FAIL: stock after sale';
  assert (select amount_millimes from public.finance_entries where source = 'sale' and source_id = s1) = 70000, 'FAIL: sale income';
  assert exists (select 1 from public.notifications where merchant_id = m1 and type = 'stock.low'), 'FAIL: low stock alert';

  -- invoice number assigned once
  r := public.invoice_sale(s1);
  assert r ->> 'invoice_number' like 'F-%-0001', 'FAIL: invoice ' || r;
  assert (public.invoice_sale(s1)) ->> 'invoice_number' = r ->> 'invoice_number', 'FAIL: invoice renumbered';

  -- cancel → stock back, income removed
  r := public.cancel_sale(s1);
  assert (select stock_qty from public.products where id = p1) = 5 and not exists (select 1 from public.finance_entries where source = 'sale' and source_id = s1), 'FAIL: cancel ' || r;
  r := public.adjust_stock(p1, 4, 'casse');
  assert (select stock_qty from public.products where id = p1) = 4, 'FAIL: adjust';

  -- clients cannot change stock directly; another owner sees nothing
  begin
    update public.products set stock_qty = 999 where id = p1;
    raise exception 'FAIL: stock writable';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  perform public.create_merchant('Stock B', 'stock-b-' || substr(ub::text, 1, 8));
  select count(*) into n from public.products where merchant_id = m1;
  assert n = 0, 'FAIL: B sees A products';
  r := public.record_sale(m1, jsonb_build_array(jsonb_build_object('product_id', p1, 'qty', 1)));
  assert r ->> 'error' = 'forbidden', 'FAIL: B sold A stock';
  raise exception 'ALL_TESTS_PASSED';
end $$;
