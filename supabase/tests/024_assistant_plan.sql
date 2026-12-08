-- Assistant plan: paid add-on (1/6/12 months), its own invoice, recorded by the admin, demo accounts free; the subscription flow ignores it.
do $$
declare adm uuid := gen_random_uuid(); ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); m1 uuid; m2 uuid;
  inv uuid; inv2 uuid; sinv uuid; price uuid; r jsonb; until1 timestamptz;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (adm, 'ap-adm-' || adm || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (ua, 'ap-a-' || ua || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (ub, 'ap-b-' || ub || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  insert into public.platform_admins (user_id) values (adm);
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  m2 := public.create_merchant('Plan B', 'plan-b-' || substr(ub::text, 1, 8));
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Plan A', 'plan-a-' || substr(ua::text, 1, 8));

  assert (select count(*) from public.assistant_prices where is_active) = 3, 'FAIL: 3 prices';
  assert not public.assistant_active(m1), 'FAIL: active without paying';
  begin perform public.request_assistant_invoice(m2, 1); raise exception 'FAIL: invoiced another merchant'; exception when insufficient_privilege then null; end;
  begin perform public.request_assistant_invoice(m1, 3); raise exception 'FAIL: 3 months accepted'; exception when others then if sqlerrm <> 'price_not_found' then raise; end if; end;
  inv := public.request_assistant_invoice(m1, 1);
  inv2 := public.request_assistant_invoice(m1, 6);
  assert (select status from public.invoices where id = inv) = 'void', 'FAIL: old assistant invoice kept open';
  assert (select kind from public.invoices where id = inv2) = 'assistant' and (select total_millimes from public.invoices where id = inv2) = (select amount_millimes from public.assistant_prices where months = 6), 'FAIL: invoice';
  -- asking for the main plan does not void the assistant invoice
  select id into price from public.plan_prices where is_active order by interval_months limit 1;
  sinv := public.request_subscription_invoice(m1, price, 1);
  assert (select status from public.invoices where id = inv2) = 'open', 'FAIL: subscription request voided the assistant invoice';
  begin perform public.admin_record_assistant_payment(m1, 6, 449000, 'cash'); raise exception 'FAIL: merchant recorded a payment'; exception when insufficient_privilege then null; end;
  begin update public.assistant_prices set amount_millimes = 1 where months = 1; exception when insufficient_privilege then null; end;
  assert (select amount_millimes from public.assistant_prices where months = 1) > 1, 'FAIL: merchant changed a price';

  -- admin records it: active 6 months, reply cap set; the subscription form refuses the assistant invoice and vice versa
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  begin perform public.admin_record_payment(m1, price, 1, 1000, 'cash', null, null, inv2); raise exception 'FAIL: assistant invoice paid as subscription'; exception when others then if sqlerrm <> 'invoice_wrong_kind' then raise; end if; end;
  begin perform public.admin_record_assistant_payment(m1, 1, 1000, 'cash', null, sinv); raise exception 'FAIL: subscription invoice paid as assistant'; exception when others then if sqlerrm <> 'invoice_wrong_kind' then raise; end if; end;
  r := public.admin_record_assistant_payment(m1, 6, 449000, 'bank_transfer', 'VIR-1', inv2);
  assert (r ->> 'ok')::boolean, 'FAIL: record ' || r;
  assert (select status from public.invoices where id = inv2) = 'paid', 'FAIL: invoice not paid';
  assert public.assistant_active(m1), 'FAIL: not active after payment';
  select active_until into until1 from public.assistant_subscriptions where merchant_id = m1;
  assert until1 between now() + interval '5 months 27 days' and now() + interval '6 months 1 day', 'FAIL: 6 months ' || until1;
  assert (select monthly_reply_cap from public.assistant_settings where merchant_id = m1) = 800, 'FAIL: reply cap';
  -- renewal stacks on the remaining time
  r := public.admin_record_assistant_payment(m1, 1, 89000, 'cash');
  assert (select active_until from public.assistant_subscriptions where merchant_id = m1) > until1 + interval '27 days', 'FAIL: renewal does not stack';
  update public.assistant_prices set amount_millimes = 99000 where months = 1;
  assert (select amount_millimes from public.assistant_prices where months = 1) = 99000, 'FAIL: admin price edit';

  -- RLS: B sees nothing of A; expired = off; demo account = free
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  assert (select count(*) from public.assistant_subscriptions) = 0, 'FAIL: B sees A plan';
  perform set_config('role', 'postgres', true);
  update public.assistant_subscriptions set active_until = now() - interval '1 minute' where merchant_id = m1;
  assert not public.assistant_active(m1), 'FAIL: expired still active';
  update public.merchants set is_demo = true where id = m2;
  assert public.assistant_active(m2), 'FAIL: demo not free';
  raise exception 'ALL_TESTS_PASSED';
end $$;
