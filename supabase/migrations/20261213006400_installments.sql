-- Paiement par tranches: a merchant records a sale paid in instalments; the customer's Wallet card
-- reminds them 10 days, 7 days and 1 day before each due date, and on the day itself.

create table public.installment_plans (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  title text not null check (length(title) between 1 and 80),
  total_millimes bigint not null check (total_millimes > 0),
  note text check (length(note) <= 300),
  status text not null default 'active' check (status in ('active', 'completed', 'canceled')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger installment_plans_touch before update on public.installment_plans for each row execute function private.touch_updated_at();
create index installment_plans_customer_idx on public.installment_plans (customer_id, created_at desc);
create index installment_plans_merchant_idx on public.installment_plans (merchant_id, status);

create table public.installments (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.installment_plans (id) on delete cascade,
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  seq int not null check (seq between 1 and 60),
  due_date date not null,
  amount_millimes bigint not null check (amount_millimes > 0),
  paid_at timestamptz,
  reminded_10_at timestamptz,
  reminded_7_at timestamptz,
  reminded_1_at timestamptz,
  reminded_0_at timestamptz,
  last_reminder_days int,               -- days left when the latest reminder went out (what the card shows)
  created_at timestamptz not null default now(),
  unique (plan_id, seq)
);
create index installments_due_idx on public.installments (due_date) where paid_at is null;
create index installments_customer_idx on public.installments (customer_id, due_date);

alter table public.installment_plans enable row level security;
alter table public.installments enable row level security;
create policy "staff read installment plans" on public.installment_plans for select to authenticated using ((select public.has_merchant_permission(merchant_id, 'customers.view')));
create policy "managers add installment plans" on public.installment_plans for insert to authenticated with check ((select public.has_merchant_permission(merchant_id, 'customers.manage')));
create policy "managers update installment plans" on public.installment_plans for update to authenticated using ((select public.has_merchant_permission(merchant_id, 'customers.manage')));
create policy "managers delete installment plans" on public.installment_plans for delete to authenticated using ((select public.has_merchant_permission(merchant_id, 'customers.manage')));
create policy "staff read installments" on public.installments for select to authenticated using ((select public.has_merchant_permission(merchant_id, 'customers.view')));
create policy "managers add installments" on public.installments for insert to authenticated with check ((select public.has_merchant_permission(merchant_id, 'customers.manage')));
create policy "managers update installments" on public.installments for update to authenticated using ((select public.has_merchant_permission(merchant_id, 'customers.manage')));
create policy "managers delete installments" on public.installments for delete to authenticated using ((select public.has_merchant_permission(merchant_id, 'customers.manage')));
grant select, insert, update, delete on public.installment_plans, public.installments to authenticated;

-- An instalment must belong to its plan's merchant and customer.
create or replace function private.installment_matches_plan()
returns trigger language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  select merchant_id, customer_id into p from public.installment_plans where id = new.plan_id;
  if p.merchant_id is distinct from new.merchant_id or p.customer_id is distinct from new.customer_id then
    raise exception 'installment_plan_mismatch';
  end if;
  return new;
end $$;
create trigger installments_match before insert or update of plan_id, merchant_id, customer_id on public.installments
  for each row execute function private.installment_matches_plan();

-- Any change refreshes the customer's Wallet cards at that merchant (the card shows the next instalment).
create or replace function private.installments_refresh_cards()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record; m uuid; c uuid;
begin
  m := coalesce(new.merchant_id, old.merchant_id); c := coalesce(new.customer_id, old.customer_id);
  for r in select id from public.loyalty_cards where customer_id = c and merchant_id = m and status <> 'archived' loop
    perform private.enqueue_job('wallet.update', jsonb_build_object('card_id', r.id), 'card:' || r.id::text, interval '3 seconds');
  end loop;
  -- a plan whose instalments are all paid is completed (and re-opened if one is unpaid again)
  if tg_op <> 'DELETE' then
    update public.installment_plans p set status = case when exists (select 1 from public.installments i where i.plan_id = p.id and i.paid_at is null) then 'active' else 'completed' end
      where p.id = new.plan_id and p.status <> 'canceled';
  end if;
  return null;
end $$;
create trigger installments_refresh after insert or update of paid_at, due_date, amount_millimes or delete on public.installments
  for each row execute function private.installments_refresh_cards();

-- Hourly: from 09:00 merchant time, queue the reminder due today for each unpaid instalment.
create or replace function private.run_installment_reminders()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in
    with due as (
      select i.id, i.due_date - (now() at time zone m.timezone)::date as days_left,
             i.reminded_10_at, i.reminded_7_at, i.reminded_1_at, i.reminded_0_at
      from public.installments i
      join public.installment_plans p on p.id = i.plan_id and p.status = 'active'
      join public.merchants m on m.id = i.merchant_id
      where i.paid_at is null
        and extract(hour from now() at time zone m.timezone) >= 9
        and i.due_date between (now() at time zone m.timezone)::date and (now() at time zone m.timezone)::date + 10
    ), pick as (
      select id, days_left, case
        when days_left = 0 and reminded_0_at is null then 0
        when days_left = 1 and reminded_1_at is null then 1
        when days_left between 2 and 7 and reminded_7_at is null then 7
        when days_left between 8 and 10 and reminded_10_at is null then 10
      end as stage from due
    )
    update public.installments i set
      reminded_10_at = case when pick.stage = 10 then now() else i.reminded_10_at end,
      reminded_7_at  = case when pick.stage = 7  then now() else i.reminded_7_at end,
      reminded_1_at  = case when pick.stage = 1  then now() else i.reminded_1_at end,
      reminded_0_at  = case when pick.stage = 0  then now() else i.reminded_0_at end,
      last_reminder_days = pick.days_left
    from pick where pick.id = i.id and pick.stage is not null
    returning i.id, pick.days_left
  loop
    perform private.enqueue_job('installment.notify', jsonb_build_object('installment_id', r.id, 'days', r.days_left::text), 'inst:' || r.id::text || ':' || r.days_left::text);
    n := n + 1;
  end loop;
  return jsonb_build_object('queued', n);
end $$;
revoke all on function private.run_installment_reminders() from public, anon, authenticated;

do $$ begin perform cron.schedule('vayro-installment-reminders', '7 * * * *', 'select private.run_installment_reminders()');
exception when others then raise notice 'pg_cron not available: %', sqlerrm; end $$;

-- Cancelling or re-opening a plan also refreshes the cards (the line disappears or comes back).
create or replace function private.installment_plan_refresh_cards()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select id from public.loyalty_cards where customer_id = new.customer_id and merchant_id = new.merchant_id and status <> 'archived' loop
    perform private.enqueue_job('wallet.update', jsonb_build_object('card_id', r.id), 'card:' || r.id::text, interval '3 seconds');
  end loop;
  return null;
end $$;
create trigger installment_plans_refresh after update of status on public.installment_plans
  for each row when (old.status is distinct from new.status) execute function private.installment_plan_refresh_cards();
