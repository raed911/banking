-- VAYRO · Staff attendance (pointage), owner only.
-- A worker with pointage on is paid by the hours the owner clocks: hourly rate = monthly salary ÷ days of the month ÷ hours per day.
-- The weekly rest day is paid in full (one day's pay) without any clocking.

alter table public.finance_staff
  add column pointage boolean not null default false,
  add column daily_hours numeric(4,2) not null default 8 check (daily_hours > 0 and daily_hours <= 24),
  add column rest_weekday smallint check (rest_weekday between 0 and 6); -- 0 = Sunday … 6 = Saturday, null = no rest day
grant insert (pointage, daily_hours, rest_weekday) on public.finance_staff to authenticated;
grant update (pointage, daily_hours, rest_weekday) on public.finance_staff to authenticated;

create table public.finance_attendance (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  staff_id uuid not null references public.finance_staff (id) on delete cascade,
  work_date date not null,
  clock_in timestamptz not null,
  clock_out timestamptz,
  created_at timestamptz not null default now(),
  check (clock_out is null or (clock_out > clock_in and clock_out <= clock_in + interval '24 hours'))
);
create index finance_attendance_staff_idx on public.finance_attendance (staff_id, work_date);
create index finance_attendance_merchant_idx on public.finance_attendance (merchant_id, work_date);
create unique index finance_attendance_one_open on public.finance_attendance (staff_id) where clock_out is null;

alter table public.finance_attendance enable row level security; alter table public.finance_attendance force row level security;
grant all on public.finance_attendance to service_role;
grant select, delete on public.finance_attendance to authenticated;
grant insert (merchant_id, staff_id, work_date, clock_in, clock_out) on public.finance_attendance to authenticated;
grant update (clock_out) on public.finance_attendance to authenticated;
create policy "owner reads attendance" on public.finance_attendance for select to authenticated using ((select private.is_merchant_owner(merchant_id)));
create policy "owner adds attendance" on public.finance_attendance for insert to authenticated with check ((select private.is_merchant_owner(merchant_id))
  and exists (select 1 from public.finance_staff s where s.id = staff_id and s.merchant_id = finance_attendance.merchant_id));
create policy "owner edits attendance" on public.finance_attendance for update to authenticated using ((select private.is_merchant_owner(merchant_id)));
create policy "owner deletes attendance" on public.finance_attendance for delete to authenticated using ((select private.is_merchant_owner(merchant_id)));
