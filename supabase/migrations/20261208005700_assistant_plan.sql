-- VAYRO · Assistant plan: the AI assistant is a paid add-on (1, 6 or 12 months), invoiced and recorded like the subscription.
alter table public.invoices add column kind text not null default 'subscription' check (kind in ('subscription', 'assistant'));

create table public.assistant_prices (
  months int primary key check (months in (1, 6, 12)),
  amount_millimes bigint not null check (amount_millimes > 0),
  reply_cap int not null default 800 check (reply_cap between 1 and 100000),
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.assistant_prices (months, amount_millimes, reply_cap) values (1, 89000, 800), (6, 449000, 800), (12, 799000, 800);

create table public.assistant_subscriptions (
  merchant_id uuid primary key references public.merchants (id) on delete cascade,
  active_until timestamptz not null,
  months int,
  updated_at timestamptz not null default now()
);

alter table public.assistant_prices enable row level security;
alter table public.assistant_subscriptions enable row level security;
create policy "anyone signed in reads assistant prices" on public.assistant_prices for select to authenticated using (true);
create policy "admins manage assistant prices" on public.assistant_prices for update to authenticated using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));
create policy "members read assistant plan" on public.assistant_subscriptions for select to authenticated using ((select public.is_merchant_member(merchant_id)) or (select public.is_platform_admin()));
revoke all on public.assistant_prices, public.assistant_subscriptions from anon, authenticated;
grant select on public.assistant_prices, public.assistant_subscriptions to authenticated;
grant update (amount_millimes, reply_cap, is_active, updated_at) on public.assistant_prices to authenticated;

/** Assistant paid (or a sales demo account, free to show prospects). */
create or replace function public.assistant_active(p_merchant_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select is_demo from public.merchants where id = p_merchant_id), false)
    or exists (select 1 from public.assistant_subscriptions where merchant_id = p_merchant_id and active_until > now());
$$;
revoke all on function public.assistant_active(uuid) from public, anon;
grant execute on function public.assistant_active(uuid) to authenticated, service_role;

/** The merchant picks 1, 6 or 12 months: one open assistant invoice at a time. */
create or replace function public.request_assistant_invoice(p_merchant_id uuid, p_months int)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pr public.assistant_prices; inv_id uuid;
begin
  if not public.has_merchant_permission(p_merchant_id, 'billing.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into pr from public.assistant_prices where months = p_months and is_active;
  if not found then raise exception 'price_not_found'; end if;
  update public.invoices set status = 'void' where merchant_id = p_merchant_id and status = 'open' and kind = 'assistant';
  insert into public.invoices (merchant_id, number, status, currency, subtotal_millimes, total_millimes, line_items, due_at, kind)
  values (p_merchant_id, 'VAY-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.invoice_number_seq')::text, 6, '0'), 'open', 'TND',
    pr.amount_millimes, pr.amount_millimes,
    jsonb_build_array(jsonb_build_object('kind', 'assistant', 'interval_months', pr.months, 'quantity', 1, 'unit_amount_millimes', pr.amount_millimes, 'reply_cap', pr.reply_cap)),
    now() + interval '7 days', 'assistant')
  returning id into inv_id;
  perform private.audit(p_merchant_id, 'billing.assistant_requested', 'invoice', inv_id::text, jsonb_build_object('months', p_months));
  return inv_id;
end $$;
revoke all on function public.request_assistant_invoice(uuid, int) from public, anon;
grant execute on function public.request_assistant_invoice(uuid, int) to authenticated;

/** Super admin records the payment of the assistant → invoice paid → assistant extended, monthly reply cap set. */
create or replace function public.admin_record_assistant_payment(
  p_merchant_id uuid, p_months int, p_amount_millimes bigint, p_method public.payment_method,
  p_reference text default null, p_invoice_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare pr public.assistant_prices; inv public.invoices; cur timestamptz; v_start timestamptz; v_end timestamptz; pay_id uuid;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into pr from public.assistant_prices where months = p_months;
  if not found then raise exception 'price_not_found'; end if;
  if p_amount_millimes is null or p_amount_millimes < 0 then raise exception 'invalid_amount'; end if;
  select active_until into cur from public.assistant_subscriptions where merchant_id = p_merchant_id for update;
  v_start := greatest(coalesce(cur, now()), now());
  v_end := v_start + make_interval(months => p_months);

  if p_invoice_id is not null then
    select * into inv from public.invoices where id = p_invoice_id and merchant_id = p_merchant_id for update;
    if not found then raise exception 'invoice_not_found'; end if;
    if inv.status = 'paid' then raise exception 'invoice_already_paid'; end if;
    if inv.kind <> 'assistant' then raise exception 'invoice_wrong_kind'; end if;
    update public.invoices set status = 'paid', paid_at = now(), period_start = v_start, period_end = v_end where id = inv.id;
  else
    insert into public.invoices (merchant_id, number, status, currency, subtotal_millimes, total_millimes, period_start, period_end, line_items, paid_at, kind)
    values (p_merchant_id, 'VAY-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.invoice_number_seq')::text, 6, '0'), 'paid', 'TND',
      p_amount_millimes, p_amount_millimes, v_start, v_end,
      jsonb_build_array(jsonb_build_object('kind', 'assistant', 'interval_months', p_months, 'quantity', 1, 'unit_amount_millimes', p_amount_millimes, 'reply_cap', pr.reply_cap)), now(), 'assistant')
    returning * into inv;
  end if;

  insert into public.payments (merchant_id, invoice_id, amount_millimes, currency, method, reference, received_by, notes)
  values (p_merchant_id, inv.id, p_amount_millimes, 'TND', p_method, p_reference, auth.uid(), 'Assistant IA · ' || p_months || ' mois')
  returning id into pay_id;

  insert into public.assistant_subscriptions (merchant_id, active_until, months) values (p_merchant_id, v_end, p_months)
  on conflict (merchant_id) do update set active_until = excluded.active_until, months = excluded.months, updated_at = now();
  insert into public.assistant_settings (merchant_id, monthly_reply_cap) values (p_merchant_id, pr.reply_cap)
  on conflict (merchant_id) do update set monthly_reply_cap = excluded.monthly_reply_cap;

  insert into public.notifications (merchant_id, type, title, body, link)
  values (p_merchant_id, 'billing.payment_received', 'Assistant activé', 'Votre assistant est actif jusqu''au ' || to_char(v_end at time zone 'Africa/Tunis', 'DD/MM/YYYY') || '.', '/dashboard/assistant');
  perform private.audit(p_merchant_id, 'billing.assistant_paid', 'payment', pay_id::text,
    jsonb_build_object('amount_millimes', p_amount_millimes, 'months', p_months, 'active_until', v_end), 'admin');
  return jsonb_build_object('ok', true, 'payment_id', pay_id, 'invoice_id', inv.id, 'active_until', v_end);
end $$;
revoke all on function public.admin_record_assistant_payment(uuid, int, bigint, public.payment_method, text, uuid) from public, anon;
grant execute on function public.admin_record_assistant_payment(uuid, int, bigint, public.payment_method, text, uuid) to authenticated;

-- the subscription flow never touches assistant invoices
create or replace function public.request_subscription_invoice(p_merchant_id uuid, p_price_id uuid, p_quantity int default 1)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  pr public.plan_prices;
  sub public.subscriptions;
  inv_id uuid;
begin
  if not public.has_merchant_permission(p_merchant_id, 'billing.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_quantity < 1 or p_quantity > 1000 then raise exception 'invalid_quantity'; end if;
  select * into pr from public.plan_prices where id = p_price_id and is_active;
  if not found then raise exception 'price_not_found'; end if;
  select * into sub from public.subscriptions where merchant_id = p_merchant_id;
  -- void previous open invoices: only one pending request at a time
  update public.invoices set status = 'void' where merchant_id = p_merchant_id and status = 'open' and kind = 'subscription';
  insert into public.invoices (merchant_id, subscription_id, number, status, currency, subtotal_millimes, total_millimes, line_items, due_at)
  values (p_merchant_id, sub.id, 'VAY-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.invoice_number_seq')::text, 6, '0'), 'open', pr.currency,
    pr.amount_millimes * p_quantity, pr.amount_millimes * p_quantity,
    jsonb_build_array(jsonb_build_object('price_id', pr.id, 'period', pr.period, 'interval_months', pr.interval_months, 'quantity', p_quantity, 'unit_amount_millimes', pr.amount_millimes)),
    now() + interval '7 days')
  returning id into inv_id;
  perform private.audit(p_merchant_id, 'billing.invoice_requested', 'invoice', inv_id::text, jsonb_build_object('price_id', p_price_id, 'quantity', p_quantity));
  return inv_id;
end $$;

create or replace function public.admin_record_payment(
  p_merchant_id uuid, p_price_id uuid, p_quantity int, p_amount_millimes bigint, p_method public.payment_method,
  p_reference text default null, p_notes text default null, p_invoice_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pr public.plan_prices;
  sub public.subscriptions;
  inv public.invoices;
  v_start timestamptz;
  v_end timestamptz;
  pay_id uuid;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into pr from public.plan_prices where id = p_price_id;
  if not found then raise exception 'price_not_found'; end if;
  select * into sub from public.subscriptions where merchant_id = p_merchant_id for update;
  if not found then raise exception 'subscription_not_found'; end if;

  v_start := case when sub.status in ('active', 'past_due') and sub.current_period_end > now() then sub.current_period_end else now() end;
  v_end := v_start + make_interval(months => pr.interval_months);

  if p_invoice_id is not null then
    select * into inv from public.invoices where id = p_invoice_id and merchant_id = p_merchant_id for update;
    if not found then raise exception 'invoice_not_found'; end if;
    if inv.status = 'paid' then raise exception 'invoice_already_paid'; end if;
    if inv.kind <> 'subscription' then raise exception 'invoice_wrong_kind'; end if;
    update public.invoices set status = 'paid', paid_at = now(), period_start = v_start, period_end = v_end where id = inv.id;
  else
    insert into public.invoices (merchant_id, subscription_id, number, status, currency, subtotal_millimes, total_millimes, period_start, period_end, line_items, paid_at)
    values (p_merchant_id, sub.id, 'VAY-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.invoice_number_seq')::text, 6, '0'), 'paid', pr.currency,
      p_amount_millimes, p_amount_millimes, v_start, v_end,
      jsonb_build_array(jsonb_build_object('price_id', pr.id, 'period', pr.period, 'interval_months', pr.interval_months, 'quantity', p_quantity, 'unit_amount_millimes', pr.amount_millimes)), now())
    returning * into inv;
  end if;

  insert into public.payments (merchant_id, invoice_id, amount_millimes, currency, method, reference, received_by, notes)
  values (p_merchant_id, inv.id, p_amount_millimes, pr.currency, p_method, p_reference, auth.uid(), p_notes)
  returning id into pay_id;

  update public.subscriptions set
    plan_id = pr.plan_id, price_id = pr.id, quantity = p_quantity, status = 'active',
    current_period_start = case when sub.status in ('active', 'past_due') and sub.current_period_end > now() then coalesce(sub.current_period_start, v_start) else v_start end,
    current_period_end = v_end, cancel_at_period_end = false, canceled_at = null
  where id = sub.id;

  insert into public.notifications (merchant_id, type, title, body, link)
  values (p_merchant_id, 'billing.payment_received', 'Paiement reçu', 'Votre abonnement est actif jusqu''au ' || to_char(v_end at time zone 'Africa/Tunis', 'DD/MM/YYYY') || '.', '/dashboard/billing');

  perform private.audit(p_merchant_id, 'billing.payment_recorded', 'payment', pay_id::text,
    jsonb_build_object('amount_millimes', p_amount_millimes, 'method', p_method, 'reference', p_reference, 'period_end', v_end), 'admin');
  return jsonb_build_object('ok', true, 'payment_id', pay_id, 'invoice_id', inv.id, 'current_period_end', v_end);
end $$;

