-- VAYRO · 0031 · Overview for any date range (day / week / month / custom), compared with the previous period of the same length.
-- The chart can start earlier than the range (e.g. last 7 days around a single day).
create or replace function public.merchant_overview_range(p_merchant_id uuid, p_from date, p_to date, p_chart_from date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  tz text; since timestamptz; until timestamptz; prev_since timestamptz; len int; chart_since timestamptz; chart_days int; result jsonb;
begin
  if not (public.has_merchant_permission(p_merchant_id, 'dashboard.view') or public.is_platform_admin()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 366 then raise exception 'invalid_range'; end if;
  select timezone into tz from public.merchants where id = p_merchant_id;
  len := p_to - p_from + 1;
  since := p_from::timestamp at time zone tz;
  until := (p_to + 1)::timestamp at time zone tz;
  prev_since := (p_from - len)::timestamp at time zone tz;
  chart_since := least(coalesce(p_chart_from, p_from), p_from)::timestamp at time zone tz;
  chart_days := p_to - least(coalesce(p_chart_from, p_from), p_from) + 1;

  with tx as (
    select kind, amount, created_at, customer_id from public.loyalty_transactions
    where merchant_id = p_merchant_id and created_at >= least(prev_since, chart_since) and created_at < until
  ),
  cur as (select * from tx where created_at >= since),
  prv as (select * from tx where created_at >= prev_since and created_at < since),
  days as (select generate_series(0, chart_days - 1) as i),
  series as (
    select to_char((chart_since at time zone tz)::date + d.i, 'YYYY-MM-DD') as day,
      coalesce(sum(c.amount) filter (where c.kind = 'earn'), 0) as earned,
      coalesce(-sum(c.amount) filter (where c.kind = 'redeem'), 0) as redeemed,
      count(distinct c.customer_id) filter (where c.kind = 'earn') as visitors
    from days d
    left join tx c on (c.created_at at time zone tz)::date = (chart_since at time zone tz)::date + d.i
    group by d.i order by d.i
  )
  select jsonb_build_object(
    'days', len,
    'customers_total', (select count(*) from public.customers where merchant_id = p_merchant_id and deleted_at is null and created_at < until),
    'customers_new', (select count(*) from public.customers where merchant_id = p_merchant_id and deleted_at is null and created_at >= since and created_at < until),
    'customers_new_prev', (select count(*) from public.customers where merchant_id = p_merchant_id and deleted_at is null and created_at >= prev_since and created_at < since),
    'cards_active', (select count(*) from public.loyalty_cards where merchant_id = p_merchant_id and status = 'active'),
    'wallet_passes', (select count(*) from public.wallet_passes where merchant_id = p_merchant_id and removed_at is null),
    'visits', (select count(*) from cur where kind = 'earn'),
    'visits_prev', (select count(*) from prv where kind = 'earn'),
    'earned', (select coalesce(sum(amount), 0) from cur where kind = 'earn'),
    'earned_prev', (select coalesce(sum(amount), 0) from prv where kind = 'earn'),
    'rewards_redeemed', (select count(*) from cur where kind = 'redeem'),
    'rewards_redeemed_prev', (select count(*) from prv where kind = 'redeem'),
    'returning_customers', (select count(*) from (select customer_id from cur where kind = 'earn' group by customer_id having count(*) > 1) r),
    'active_customers', (select count(distinct customer_id) from cur where kind = 'earn'),
    'series', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'earned', earned, 'redeemed', redeemed, 'visitors', visitors)), '[]'::jsonb) from series),
    'programs', (select count(*) from public.loyalty_programs where merchant_id = p_merchant_id and status <> 'archived'),
    'programs_active', (select count(*) from public.loyalty_programs where merchant_id = p_merchant_id and status = 'active'),
    'has_design', exists (select 1 from public.card_designs where merchant_id = p_merchant_id),
    'has_link', exists (select 1 from public.enrollment_links where merchant_id = p_merchant_id and is_active),
    'members', (select count(*) from public.merchant_members where merchant_id = p_merchant_id and status = 'active'),
    'fraud_open', (select count(*) from public.fraud_signals where merchant_id = p_merchant_id and reviewed_at is null and severity in ('medium', 'high') and created_at >= since and created_at < until)
  ) into result;
  return result;
end $$;
revoke all on function public.merchant_overview_range(uuid, date, date, date) from public, anon;
grant execute on function public.merchant_overview_range(uuid, date, date, date) to authenticated;
