-- VAYRO · 0029 · Finance phase 2: staff & salaries (owner only).
-- Each worker: name, job, phone, monthly salary, pay day, start date (and end date when they leave).
-- Advances are paid out during the month; on pay day the owner pays the rest (salary − advances). Both are "salaries" expenses.

create table public.finance_staff (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  full_name text not null check (length(full_name) between 1 and 120),
  job_title text check (length(job_title) <= 80),
  phone text check (length(phone) <= 30),
  monthly_salary_millimes bigint not null check (monthly_salary_millimes >= 0 and monthly_salary_millimes <= 1000000000),
  pay_day int not null default 1 check (pay_day between 1 and 28),
  start_date date not null,
  end_date date,
  notes text check (length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);
create trigger finance_staff_touch before update on public.finance_staff for each row execute function private.touch_updated_at();
create index finance_staff_merchant_idx on public.finance_staff (merchant_id);

alter table public.finance_entries
  add column staff_id uuid references public.finance_staff (id) on delete set null,
  add column salary_month date check (salary_month is null or extract(day from salary_month) = 1),
  add column salary_kind text check (salary_kind in ('advance', 'salary')),
  add constraint finance_salary_fields check (salary_kind is null or salary_month is not null);
create unique index finance_one_salary_per_month on public.finance_entries (staff_id, salary_month) where salary_kind = 'salary' and staff_id is not null;
grant insert (staff_id, salary_month, salary_kind) on public.finance_entries to authenticated;

alter table public.finance_staff enable row level security; alter table public.finance_staff force row level security;
grant all on public.finance_staff to service_role;
grant select, delete on public.finance_staff to authenticated;
grant insert (merchant_id, full_name, job_title, phone, monthly_salary_millimes, pay_day, start_date, end_date, notes) on public.finance_staff to authenticated;
grant update (full_name, job_title, phone, monthly_salary_millimes, pay_day, start_date, end_date, notes) on public.finance_staff to authenticated;
create policy "owner reads staff" on public.finance_staff for select to authenticated using ((select private.is_merchant_owner(merchant_id)));
create policy "owner adds staff" on public.finance_staff for insert to authenticated with check ((select private.is_merchant_owner(merchant_id)));
create policy "owner edits staff" on public.finance_staff for update to authenticated using ((select private.is_merchant_owner(merchant_id)));
create policy "owner deletes staff" on public.finance_staff for delete to authenticated using ((select private.is_merchant_owner(merchant_id)));

-- salary entries must point at a worker of the same shop
drop policy "owner adds finance" on public.finance_entries;
create policy "owner adds finance" on public.finance_entries for insert to authenticated with check ((select private.is_merchant_owner(merchant_id)) and source = 'manual'
  and (customer_id is null or exists (select 1 from public.customers c where c.id = customer_id and c.merchant_id = finance_entries.merchant_id))
  and (staff_id is null or exists (select 1 from public.finance_staff s where s.id = staff_id and s.merchant_id = finance_entries.merchant_id))
  and (attachment_path is null or split_part(attachment_path, '/', 1) = merchant_id::text));

/** Pay one worker for a month: amount defaults to salary (prorated on the first/last month) minus that month's advances. */
create or replace function public.pay_salary(p_staff_id uuid, p_month date, p_amount_millimes bigint default null, p_method text default 'cash', p_paid_on date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.finance_staff; m date := date_trunc('month', p_month)::date; due bigint; amt bigint; tz text; today date;
begin
  select * into s from public.finance_staff where id = p_staff_id for update;
  if not found or not private.is_merchant_owner(s.merchant_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if exists (select 1 from public.finance_entries where staff_id = s.id and salary_month = m and salary_kind = 'salary') then return jsonb_build_object('ok', false, 'error', 'already_paid'); end if;
  if s.start_date > (m + interval '1 month' - interval '1 day')::date or (s.end_date is not null and s.end_date < m) then return jsonb_build_object('ok', false, 'error', 'not_employed'); end if;
  due := (public.salary_due(s.id, m) ->> 'due')::bigint;
  amt := coalesce(p_amount_millimes, due);
  if amt <= 0 then return jsonb_build_object('ok', false, 'error', 'nothing_to_pay'); end if;
  select timezone into tz from public.merchants where id = s.merchant_id;
  today := (now() at time zone coalesce(tz, 'Africa/Tunis'))::date;
  insert into public.finance_entries (merchant_id, kind, category, amount_millimes, occurred_on, label, method, status, paid_on, staff_id, salary_month, salary_kind, created_by)
  values (s.merchant_id, 'expense', 'salaries', amt, coalesce(p_paid_on, today), 'Salaire ' || to_char(m, 'MM/YYYY') || ' · ' || s.full_name,
    case when p_method in ('cash', 'card', 'cheque', 'transfer', 'other') then p_method else 'cash' end, 'paid', coalesce(p_paid_on, today), s.id, m, 'salary', auth.uid());
  return jsonb_build_object('ok', true, 'amount', amt);
end $$;

/** What is owed to a worker for a month: prorated salary, advances already given, remaining due, paid or not. */
create or replace function public.salary_due(p_staff_id uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.finance_staff; m date := date_trunc('month', p_month)::date; last date; from_d date; to_d date; days int; worked int; base bigint; adv bigint; paid bigint;
begin
  select * into s from public.finance_staff where id = p_staff_id;
  if not found or not private.is_merchant_owner(s.merchant_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  last := (m + interval '1 month' - interval '1 day')::date;
  from_d := greatest(m, s.start_date); to_d := least(last, coalesce(s.end_date, last));
  days := extract(day from last)::int;
  worked := greatest(0, to_d - from_d + 1);
  base := case when worked >= days then s.monthly_salary_millimes else round(s.monthly_salary_millimes * worked::numeric / days) end;
  select coalesce(sum(amount_millimes), 0) into adv from public.finance_entries where staff_id = s.id and salary_month = m and salary_kind = 'advance';
  select sum(amount_millimes) into paid from public.finance_entries where staff_id = s.id and salary_month = m and salary_kind = 'salary';
  return jsonb_build_object('base', base, 'advances', adv, 'due', greatest(base - adv, 0), 'paid', paid, 'worked_days', worked, 'month_days', days);
end $$;

revoke all on function public.pay_salary(uuid, date, bigint, text, date), public.salary_due(uuid, date) from public, anon;
grant execute on function public.pay_salary(uuid, date, bigint, text, date), public.salary_due(uuid, date) to authenticated;

-- pay-day reminder (added to the daily finance job)
create or replace function private.run_salary_reminders()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in
    select s.merchant_id, count(*) cnt from public.finance_staff s join public.merchants m on m.id = s.merchant_id
    where m.status = 'active' and s.start_date <= (now() at time zone m.timezone)::date and (s.end_date is null or s.end_date >= date_trunc('month', now() at time zone m.timezone)::date)
      and extract(day from now() at time zone m.timezone) >= s.pay_day
      and not exists (select 1 from public.finance_entries e where e.staff_id = s.id and e.salary_kind = 'salary' and e.salary_month = date_trunc('month', now() at time zone m.timezone)::date)
    group by s.merchant_id
  loop
    if not exists (select 1 from public.notifications where merchant_id = r.merchant_id and type = 'finance.salaries' and created_at > now() - interval '3 days') then
      insert into public.notifications (merchant_id, type, title, body, link)
      values (r.merchant_id, 'finance.salaries', 'Salaires à payer', r.cnt || ' salaire(s) à payer ce mois-ci', '/dashboard/finance/staff');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
do $$ begin perform cron.schedule('vayro-salary-reminders', '25 6 * * *', 'select private.run_salary_reminders()');
exception when others then raise notice 'pg_cron not available: %', sqlerrm; end $$;
