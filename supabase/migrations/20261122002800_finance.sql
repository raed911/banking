-- VAYRO · 0028 · Finance (phase 1): simple cash book for the shop owner.
-- Income (automatic from amounts typed at the scanner / completed appointments, or manual) and expenses
-- (categories, optional invoice photo, paid/unpaid with due date, monthly recurring). No taxes (the accountant handles them).
-- Owner only: other roles never see amounts, profits or salaries.

create or replace function private.is_merchant_owner(p_merchant uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.merchant_members mm join public.roles r on r.id = mm.role_id
    where mm.merchant_id = p_merchant and mm.user_id = auth.uid() and mm.status = 'active' and r.key = 'owner' and r.is_system
  );
$$;
grant execute on function private.is_merchant_owner(uuid) to authenticated;

create table public.finance_recurring (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  label text not null check (length(label) between 1 and 120),
  category text not null check (category in ('suppliers', 'rent', 'utilities', 'internet', 'salaries', 'equipment', 'marketing', 'supplies', 'other')),
  amount_millimes bigint not null check (amount_millimes > 0 and amount_millimes <= 100000000000),
  day_of_month int not null check (day_of_month between 1 and 28),
  active boolean not null default true,
  last_month date, -- first day of the last month generated
  created_at timestamptz not null default now()
);

create table public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  kind text not null check (kind in ('income', 'expense')),
  category text not null check (
    (kind = 'income' and category in ('services', 'products', 'other'))
    or (kind = 'expense' and category in ('suppliers', 'rent', 'utilities', 'internet', 'salaries', 'equipment', 'marketing', 'supplies', 'other'))),
  amount_millimes bigint not null check (amount_millimes > 0 and amount_millimes <= 100000000000),
  occurred_on date not null,
  label text check (length(label) <= 120),
  note text check (length(note) <= 500),
  method text check (method in ('cash', 'card', 'cheque', 'transfer', 'other')),
  status text not null default 'paid' check (status in ('paid', 'unpaid')),
  due_on date,
  paid_on date,
  attachment_path text check (attachment_path is null or length(attachment_path) <= 300),
  source text not null default 'manual' check (source in ('manual', 'loyalty', 'appointment', 'recurring')),
  source_id uuid,
  recurring_id uuid references public.finance_recurring (id) on delete set null,
  customer_id uuid references public.customers (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind = 'expense' or status = 'paid')
);
create trigger finance_entries_touch before update on public.finance_entries for each row execute function private.touch_updated_at();
create index finance_entries_merchant_date_idx on public.finance_entries (merchant_id, occurred_on desc);
create index finance_entries_unpaid_idx on public.finance_entries (merchant_id, due_on) where status = 'unpaid';
create unique index finance_entries_source_uniq on public.finance_entries (source, source_id) where source_id is not null;

alter table public.finance_entries enable row level security;   alter table public.finance_entries force row level security;
alter table public.finance_recurring enable row level security; alter table public.finance_recurring force row level security;
grant all on public.finance_entries, public.finance_recurring to service_role;
grant select, delete on public.finance_entries, public.finance_recurring to authenticated;
grant insert (merchant_id, kind, category, amount_millimes, occurred_on, label, note, method, status, due_on, paid_on, attachment_path, customer_id, created_by) on public.finance_entries to authenticated;
grant update (category, amount_millimes, occurred_on, label, note, method, status, due_on, paid_on, attachment_path) on public.finance_entries to authenticated;
grant insert (merchant_id, label, category, amount_millimes, day_of_month, active) on public.finance_recurring to authenticated;
grant update (label, category, amount_millimes, day_of_month, active) on public.finance_recurring to authenticated;
create policy "owner reads finance" on public.finance_entries for select to authenticated using ((select private.is_merchant_owner(merchant_id)));
create policy "owner adds finance" on public.finance_entries for insert to authenticated with check ((select private.is_merchant_owner(merchant_id)) and source = 'manual'
  and (customer_id is null or exists (select 1 from public.customers c where c.id = customer_id and c.merchant_id = finance_entries.merchant_id))
  and (attachment_path is null or split_part(attachment_path, '/', 1) = merchant_id::text));
create policy "owner edits finance" on public.finance_entries for update to authenticated using ((select private.is_merchant_owner(merchant_id)))
  with check (attachment_path is null or split_part(attachment_path, '/', 1) = merchant_id::text);
create policy "owner deletes manual finance" on public.finance_entries for delete to authenticated using ((select private.is_merchant_owner(merchant_id)) and source in ('manual', 'recurring'));
create policy "owner reads recurring" on public.finance_recurring for select to authenticated using ((select private.is_merchant_owner(merchant_id)));
create policy "owner adds recurring" on public.finance_recurring for insert to authenticated with check ((select private.is_merchant_owner(merchant_id)));
create policy "owner edits recurring" on public.finance_recurring for update to authenticated using ((select private.is_merchant_owner(merchant_id)));
create policy "owner deletes recurring" on public.finance_recurring for delete to authenticated using ((select private.is_merchant_owner(merchant_id)));

-- ───────── invoice photos: private bucket, owner only, files under "<merchant_id>/…" ─────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('finance-docs', 'finance-docs', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create or replace function private.can_use_finance_doc(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.merchants m where m.id::text = (storage.foldername(object_name))[1] and private.is_merchant_owner(m.id));
$$;
grant execute on function private.can_use_finance_doc(text) to authenticated;
create policy "finance docs read" on storage.objects for select to authenticated using (bucket_id = 'finance-docs' and private.can_use_finance_doc(name));
create policy "finance docs insert" on storage.objects for insert to authenticated with check (bucket_id = 'finance-docs' and private.can_use_finance_doc(name));
create policy "finance docs delete" on storage.objects for delete to authenticated using (bucket_id = 'finance-docs' and private.can_use_finance_doc(name));

-- ───────── automatic income ─────────
-- Amount paid typed at the scanner, or on a completed appointment (through the stamp) → income "services".
create or replace function private.finance_from_ledger()
returns trigger language plpgsql security definer set search_path = '' as $$
declare tz text; orig uuid;
begin
  if new.kind = 'earn' and coalesce(new.purchase_amount_millimes, 0) > 0 then
    select timezone into tz from public.merchants where id = new.merchant_id;
    insert into public.finance_entries (merchant_id, kind, category, amount_millimes, occurred_on, label, source, source_id, customer_id)
    values (new.merchant_id, 'income', 'services', new.purchase_amount_millimes, (new.created_at at time zone coalesce(tz, 'Africa/Tunis'))::date,
      case when new.idempotency_key like 'appointment:%' then 'Rendez-vous' else 'Passage en caisse' end, 'loyalty', new.id, new.customer_id)
    on conflict do nothing;
  elsif new.kind = 'reverse' and new.reversed_transaction_id is not null then
    delete from public.finance_entries where source = 'loyalty' and source_id = new.reversed_transaction_id;
  end if;
  return null;
end $$;
create trigger loyalty_transactions_finance after insert on public.loyalty_transactions for each row execute function private.finance_from_ledger();

-- Completed appointment for a customer without a loyalty card: the amount still counts as income.
create or replace function private.finance_from_appointment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare tz text;
begin
  if new.status = 'completed' and old.status <> 'completed' and new.card_id is null and coalesce(new.amount_millimes, 0) > 0 then
    select timezone into tz from public.merchants where id = new.merchant_id;
    insert into public.finance_entries (merchant_id, kind, category, amount_millimes, occurred_on, label, source, source_id, customer_id)
    values (new.merchant_id, 'income', 'services', new.amount_millimes, (now() at time zone coalesce(tz, 'Africa/Tunis'))::date, 'Rendez-vous', 'appointment', new.id, new.customer_id)
    on conflict do nothing;
  end if;
  return null;
end $$;
create trigger appointments_finance after update of status on public.appointments for each row execute function private.finance_from_appointment();

-- backfill income from the existing ledger
insert into public.finance_entries (merchant_id, kind, category, amount_millimes, occurred_on, label, source, source_id, customer_id)
select t.merchant_id, 'income', 'services', t.purchase_amount_millimes, (t.created_at at time zone coalesce(m.timezone, 'Africa/Tunis'))::date,
  case when t.idempotency_key like 'appointment:%' then 'Rendez-vous' else 'Passage en caisse' end, 'loyalty', t.id, t.customer_id
from public.loyalty_transactions t join public.merchants m on m.id = t.merchant_id
where t.kind = 'earn' and coalesce(t.purchase_amount_millimes, 0) > 0
  and not exists (select 1 from public.loyalty_transactions r where r.reversed_transaction_id = t.id)
on conflict do nothing;

-- ───────── monthly recurring expenses + due-date reminders (daily) ─────────
create or replace function private.run_finance_daily()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; created int := 0; reminded int := 0; tz text; today date; month_start date;
begin
  for r in select f.*, m.timezone from public.finance_recurring f join public.merchants m on m.id = f.merchant_id where f.active and m.status = 'active' loop
    today := (now() at time zone coalesce(r.timezone, 'Africa/Tunis'))::date;
    month_start := date_trunc('month', today)::date;
    if extract(day from today) >= r.day_of_month and (r.last_month is null or r.last_month < month_start) then
      insert into public.finance_entries (merchant_id, kind, category, amount_millimes, occurred_on, label, status, due_on, source, recurring_id)
      values (r.merchant_id, 'expense', r.category, r.amount_millimes, month_start + (r.day_of_month - 1), r.label, 'unpaid', month_start + (r.day_of_month - 1), 'recurring', r.id);
      update public.finance_recurring set last_month = month_start where id = r.id;
      created := created + 1;
    end if;
  end loop;
  -- one reminder per merchant per day for unpaid bills due within 3 days (or overdue)
  for r in select e.merchant_id, count(*) n, sum(e.amount_millimes) total from public.finance_entries e
           where e.status = 'unpaid' and e.due_on is not null and e.due_on <= current_date + 3 group by e.merchant_id loop
    if not exists (select 1 from public.notifications where merchant_id = r.merchant_id and type = 'finance.due' and created_at > now() - interval '20 hours') then
      insert into public.notifications (merchant_id, type, title, body, link)
      values (r.merchant_id, 'finance.due', 'Factures à payer', r.n || ' facture(s) à payer bientôt : ' || to_char(r.total / 1000.0, 'FM999G999G990D000') || ' TND', '/dashboard/finance?tab=unpaid');
      reminded := reminded + 1;
    end if;
  end loop;
  return jsonb_build_object('recurring', created, 'reminders', reminded);
end $$;
do $$ begin perform cron.schedule('vayro-finance-daily', '20 6 * * *', 'select private.run_finance_daily()');
exception when others then raise notice 'pg_cron not available: %', sqlerrm; end $$;

-- monthly summary for the dashboard (owner only)
create or replace function public.finance_summary(p_merchant_id uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_merchant_owner(p_merchant_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'income', coalesce((select sum(amount_millimes) from public.finance_entries where merchant_id = p_merchant_id and kind = 'income' and occurred_on between p_from and p_to), 0),
    'expense', coalesce((select sum(amount_millimes) from public.finance_entries where merchant_id = p_merchant_id and kind = 'expense' and occurred_on between p_from and p_to), 0),
    'unpaid', coalesce((select sum(amount_millimes) from public.finance_entries where merchant_id = p_merchant_id and status = 'unpaid'), 0),
    'by_category', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'category', category, 'total', total) order by total desc)
      from (select kind, category, sum(amount_millimes) total from public.finance_entries where merchant_id = p_merchant_id and occurred_on between p_from and p_to group by kind, category) x), '[]'),
    'by_month', coalesce((select jsonb_agg(jsonb_build_object('month', to_char(mo, 'YYYY-MM'), 'income', inc, 'expense', exp) order by mo)
      from (select date_trunc('month', occurred_on)::date mo, sum(amount_millimes) filter (where kind = 'income') inc, sum(amount_millimes) filter (where kind = 'expense') exp
            from public.finance_entries where merchant_id = p_merchant_id and occurred_on > p_to - interval '6 months' and occurred_on <= p_to group by 1) y), '[]'));
end $$;
revoke all on function public.finance_summary(uuid, date, date) from public, anon;
grant execute on function public.finance_summary(uuid, date, date) to authenticated;
