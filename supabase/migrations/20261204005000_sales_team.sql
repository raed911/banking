-- VAYRO · Sales team: commercial staff with their own sign-up link, merchants attributed to them, commissions on
-- every payment of their merchants (first payment / renewals), a monthly target and bonus, and monthly statements.
-- Partner merchants are out of scope (they pay the partner, not VAYRO).

create table public.sales_reps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  email extensions.citext not null unique,
  full_name text not null check (length(trim(full_name)) between 2 and 80),
  phone text,
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9-]{2,29}$'),
  base_salary_millimes bigint not null default 600000 check (base_salary_millimes between 0 and 100000000),
  first_rate numeric(5,2) not null default 20 check (first_rate between 0 and 100),
  renewal_rate numeric(5,2) not null default 10 check (renewal_rate between 0 and 100),
  monthly_target int not null default 0 check (monthly_target between 0 and 1000),
  target_bonus_millimes bigint not null default 0 check (target_bonus_millimes between 0 and 100000000),
  start_date date not null default (now() at time zone 'Africa/Tunis')::date,
  end_date date,
  created_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);

alter table public.merchants add column if not exists sales_rep_id uuid references public.sales_reps (id) on delete set null;
create index if not exists merchants_sales_rep_idx on public.merchants (sales_rep_id) where sales_rep_id is not null;

/** A month paid to a rep: the amounts are frozen when the admin marks it paid. */
create table public.sales_payouts (
  id uuid primary key default gen_random_uuid(),
  rep_id uuid not null references public.sales_reps (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  new_customers int not null,
  salary_millimes bigint not null,
  commissions_millimes bigint not null,
  bonus_millimes bigint not null,
  total_millimes bigint not null,
  paid_at timestamptz not null default now(),
  paid_by uuid references auth.users (id) on delete set null,
  unique (rep_id, month)
);

alter table public.sales_reps enable row level security; alter table public.sales_reps force row level security;
alter table public.sales_payouts enable row level security; alter table public.sales_payouts force row level security;
grant all on public.sales_reps, public.sales_payouts to service_role;
grant select on public.sales_reps, public.sales_payouts to authenticated;
create policy "rep reads itself" on public.sales_reps for select to authenticated using (user_id = (select auth.uid()) or (select public.is_platform_admin()));
create policy "rep reads its payouts" on public.sales_payouts for select to authenticated
  using ((select public.is_platform_admin()) or exists (select 1 from public.sales_reps r where r.id = rep_id and r.user_id = (select auth.uid())));

create or replace function private.can_see_rep(p_rep uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_platform_admin() or exists (select 1 from public.sales_reps where id = p_rep and user_id = auth.uid());
$$;

/** Every payment of the rep's merchants while the rep works here: the merchant's first payment at first_rate, later ones at renewal_rate. */
create or replace function private.sales_lines(p_rep uuid)
returns table (payment_id uuid, merchant_id uuid, merchant_name text, received_at timestamptz, month date, amount_millimes bigint, kind text, rate numeric, commission_millimes bigint)
language sql stable security definer set search_path = '' as $$
  with r as (select * from public.sales_reps where id = p_rep),
  pays as (
    select p.id, p.merchant_id, m.name, p.received_at, p.amount_millimes,
      row_number() over (partition by p.merchant_id order by p.received_at, p.id) as n
    from public.payments p join public.merchants m on m.id = p.merchant_id
    where m.sales_rep_id = p_rep
  )
  select pays.id, pays.merchant_id, pays.name, pays.received_at,
    date_trunc('month', pays.received_at at time zone 'Africa/Tunis')::date,
    pays.amount_millimes,
    case when pays.n = 1 then 'first' else 'renewal' end,
    case when pays.n = 1 then r.first_rate else r.renewal_rate end,
    round(pays.amount_millimes * (case when pays.n = 1 then r.first_rate else r.renewal_rate end) / 100)::bigint
  from pays, r
  where (pays.received_at at time zone 'Africa/Tunis')::date >= r.start_date
    and (r.end_date is null or (pays.received_at at time zone 'Africa/Tunis')::date <= r.end_date);
$$;

/** Payments that earned the rep a commission (newest first). */
create or replace function public.sales_rep_lines(p_rep uuid)
returns table (payment_id uuid, merchant_id uuid, merchant_name text, received_at timestamptz, month date, amount_millimes bigint, kind text, rate numeric, commission_millimes bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_see_rep(p_rep) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select * from private.sales_lines(p_rep) l order by l.received_at desc;
end $$;

/** Month by month: new paying merchants, salary, commissions, bonus (target reached), total, paid or not. */
create or replace function private.sales_months(p_rep uuid)
returns table (month date, new_customers int, salary_millimes bigint, commissions_millimes bigint, bonus_millimes bigint, total_millimes bigint, paid_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with r as (select * from public.sales_reps where id = p_rep),
  months as (
    select generate_series(date_trunc('month', r.start_date)::date,
      date_trunc('month', least(coalesce(r.end_date, (now() at time zone 'Africa/Tunis')::date), (now() at time zone 'Africa/Tunis')::date))::date,
      interval '1 month')::date as month
    from r
  ),
  live as (
    select mo.month,
      (select count(*) from private.sales_lines(p_rep) l where l.month = mo.month and l.kind = 'first')::int as new_customers,
      r.base_salary_millimes as salary,
      coalesce((select sum(l.commission_millimes) from private.sales_lines(p_rep) l where l.month = mo.month), 0)::bigint as commissions,
      r.monthly_target, r.target_bonus_millimes
    from months mo, r
  )
  select l.month,
    coalesce(p.new_customers, l.new_customers),
    coalesce(p.salary_millimes, l.salary),
    coalesce(p.commissions_millimes, l.commissions),
    coalesce(p.bonus_millimes, case when l.monthly_target > 0 and l.new_customers >= l.monthly_target then l.target_bonus_millimes else 0 end),
    coalesce(p.total_millimes, l.salary + l.commissions + case when l.monthly_target > 0 and l.new_customers >= l.monthly_target then l.target_bonus_millimes else 0 end),
    p.paid_at
  from live l left join public.sales_payouts p on p.rep_id = p_rep and p.month = l.month
  order by l.month desc;
$$;

create or replace function public.sales_rep_months(p_rep uuid)
returns table (month date, new_customers int, salary_millimes bigint, commissions_millimes bigint, bonus_millimes bigint, total_millimes bigint, paid_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_see_rep(p_rep) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select * from private.sales_months(p_rep);
end $$;

/** The rep's merchants: subscription state, what they paid, the commission they earned the rep. Not their customers. */
create or replace function public.sales_rep_merchants(p_rep uuid)
returns table (merchant_id uuid, name text, city text, created_at timestamptz, sub_status public.subscription_status, trial_ends_at timestamptz, period_end timestamptz, paid_millimes bigint, commission_millimes bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_see_rep(p_rep) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select m.id, m.name, m.city, m.created_at, s.status, s.trial_ends_at, s.current_period_end,
    coalesce((select sum(p.amount_millimes) from public.payments p where p.merchant_id = m.id), 0)::bigint,
    coalesce((select sum(l.commission_millimes) from private.sales_lines(p_rep) l where l.merchant_id = m.id), 0)::bigint
  from public.merchants m left join public.subscriptions s on s.merchant_id = m.id
  where m.sales_rep_id = p_rep
  order by m.created_at desc;
end $$;

/** The signed-in user's rep id; links the account the first time by its (confirmed) email. */
create or replace function public.my_sales_rep()
returns uuid language plpgsql security definer set search_path = '' as $$
declare rid uuid; em text;
begin
  if auth.uid() is null then return null; end if;
  select id into rid from public.sales_reps where user_id = auth.uid();
  if rid is not null then return rid; end if;
  select email into em from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if em is null then return null; end if;
  update public.sales_reps set user_id = auth.uid() where email = em::extensions.citext and user_id is null returning id into rid;
  return rid;
end $$;

/** A new business signed up through a rep's link: attach it to that rep (VAYRO businesses only, once). */
create or replace function public.attach_sales_rep(p_merchant_id uuid, p_code text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare rid uuid;
begin
  if not public.is_merchant_member(p_merchant_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  select id into rid from public.sales_reps where code = lower(trim(p_code))
    and (end_date is null or end_date >= (now() at time zone 'Africa/Tunis')::date);
  if rid is null then return false; end if;
  update public.merchants set sales_rep_id = rid
  where id = p_merchant_id and sales_rep_id is null and partner_id is null and created_at > now() - interval '1 day';
  if found then perform private.audit(p_merchant_id, 'sales.attributed', 'merchant', p_merchant_id::text, jsonb_build_object('rep', rid)); end if;
  return found;
end $$;

-- ───────────── Admin ─────────────

/** All reps with this month's figures. */
create or replace function public.admin_sales_reps()
returns table (id uuid, full_name text, email text, phone text, code text, linked boolean, end_date date, monthly_target int,
  merchants int, trials_this_month int, new_this_month int, commissions_this_month bigint, total_this_month bigint, unpaid_millimes bigint)
language plpgsql stable security definer set search_path = '' as $$
declare cur date := date_trunc('month', now() at time zone 'Africa/Tunis')::date;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select r.id, r.full_name, r.email::text, r.phone, r.code, r.user_id is not null, r.end_date, r.monthly_target,
    (select count(*) from public.merchants m where m.sales_rep_id = r.id)::int,
    (select count(*) from public.merchants m where m.sales_rep_id = r.id and date_trunc('month', m.created_at at time zone 'Africa/Tunis')::date = cur)::int,
    coalesce((select mo.new_customers from private.sales_months(r.id) mo where mo.month = cur), 0),
    coalesce((select mo.commissions_millimes from private.sales_months(r.id) mo where mo.month = cur), 0),
    coalesce((select mo.total_millimes from private.sales_months(r.id) mo where mo.month = cur), 0),
    coalesce((select sum(mo.total_millimes) from private.sales_months(r.id) mo where mo.paid_at is null and mo.month < cur), 0)::bigint
  from public.sales_reps r
  order by r.end_date nulls first, r.created_at;
end $$;

/** Create or update a rep (links the account at once if that email already has one). */
create or replace function public.admin_save_sales_rep(p_id uuid, p_full_name text, p_email text, p_phone text, p_code text,
  p_salary_millimes bigint, p_first_rate numeric, p_renewal_rate numeric, p_target int, p_bonus_millimes bigint, p_start date, p_end date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare rid uuid; uid uuid;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select id into uid from auth.users where email = lower(trim(p_email));
  if p_id is null then
    insert into public.sales_reps (full_name, email, phone, code, base_salary_millimes, first_rate, renewal_rate, monthly_target, target_bonus_millimes, start_date, end_date, user_id)
    values (trim(p_full_name), lower(trim(p_email)), nullif(trim(coalesce(p_phone, '')), ''), lower(trim(p_code)), p_salary_millimes, p_first_rate, p_renewal_rate,
      p_target, p_bonus_millimes, coalesce(p_start, (now() at time zone 'Africa/Tunis')::date), p_end, uid)
    returning id into rid;
    perform private.audit(null, 'sales.rep_created', 'sales_rep', rid::text, jsonb_build_object('name', p_full_name), 'admin');
  else
    update public.sales_reps set full_name = trim(p_full_name), email = lower(trim(p_email)), phone = nullif(trim(coalesce(p_phone, '')), ''),
      code = lower(trim(p_code)), base_salary_millimes = p_salary_millimes, first_rate = p_first_rate, renewal_rate = p_renewal_rate,
      monthly_target = p_target, target_bonus_millimes = p_bonus_millimes, start_date = coalesce(p_start, start_date), end_date = p_end,
      user_id = case when email = lower(trim(p_email))::extensions.citext then user_id else uid end
    where id = p_id returning id into rid;
    if rid is null then raise exception 'not_found'; end if;
    perform private.audit(null, 'sales.rep_updated', 'sales_rep', rid::text, '{}'::jsonb, 'admin');
  end if;
  return rid;
end $$;

/** Attach a business to a rep by hand (or detach it with null). */
create or replace function public.admin_set_merchant_sales_rep(p_merchant_id uuid, p_rep uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.merchants set sales_rep_id = p_rep where id = p_merchant_id and partner_id is null;
  if not found then raise exception 'not_found'; end if;
  perform private.audit(p_merchant_id, 'sales.attributed', 'merchant', p_merchant_id::text, jsonb_build_object('rep', p_rep), 'admin');
end $$;

/** The admin pays a finished month: its amounts are frozen. */
create or replace function public.admin_pay_sales_month(p_rep uuid, p_month date)
returns void language plpgsql security definer set search_path = '' as $$
declare mo record;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into mo from private.sales_months(p_rep) m where m.month = date_trunc('month', p_month)::date;
  if mo.month is null then raise exception 'not_found'; end if;
  if mo.paid_at is not null then raise exception 'already_paid'; end if;
  insert into public.sales_payouts (rep_id, month, new_customers, salary_millimes, commissions_millimes, bonus_millimes, total_millimes, paid_by)
  values (p_rep, mo.month, mo.new_customers, mo.salary_millimes, mo.commissions_millimes, mo.bonus_millimes, mo.total_millimes, auth.uid());
  perform private.audit(null, 'sales.month_paid', 'sales_rep', p_rep::text, jsonb_build_object('month', mo.month, 'total', mo.total_millimes), 'admin');
end $$;

revoke all on function public.sales_rep_lines(uuid), public.sales_rep_months(uuid), public.sales_rep_merchants(uuid), public.my_sales_rep(),
  public.attach_sales_rep(uuid, text), public.admin_sales_reps(),
  public.admin_save_sales_rep(uuid, text, text, text, text, bigint, numeric, numeric, int, bigint, date, date),
  public.admin_set_merchant_sales_rep(uuid, uuid), public.admin_pay_sales_month(uuid, date) from public, anon;
grant execute on function public.sales_rep_lines(uuid), public.sales_rep_months(uuid), public.sales_rep_merchants(uuid), public.my_sales_rep(),
  public.attach_sales_rep(uuid, text), public.admin_sales_reps(),
  public.admin_save_sales_rep(uuid, text, text, text, text, bigint, numeric, numeric, int, bigint, date, date),
  public.admin_set_merchant_sales_rep(uuid, uuid), public.admin_pay_sales_month(uuid, date) to authenticated;
revoke all on function private.can_see_rep(uuid), private.sales_lines(uuid), private.sales_months(uuid) from public, anon;
