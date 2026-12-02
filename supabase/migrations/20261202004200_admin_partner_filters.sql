-- VAYRO · 0042 · Admin views split by origin: VAYRO's own businesses vs each partner's.
-- p_scope: null / 'all' = everything, 'direct' = no partner, 'partners' = all partners, or a partner id.

create or replace function private.in_scope(p_partner_id uuid, p_scope text)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when p_scope is null or p_scope = 'all' then true
    when p_scope = 'direct' then p_partner_id is null
    when p_scope = 'partners' then p_partner_id is not null
    else p_partner_id::text = p_scope end;
$$;

drop function public.admin_merchants(text, text, int, int);
create or replace function public.admin_merchants(p_search text default null, p_status text default null, p_limit int default 50, p_offset int default 0, p_scope text default null)
returns table (id uuid, name text, slug text, city text, phone text, status public.merchant_status, created_at timestamptz, owner_email text,
  sub_status public.subscription_status, trial_ends_at timestamptz, current_period_end timestamptz, quantity int, period public.billing_period,
  customers bigint, cards bigint, last_activity timestamptz, total_count bigint, partner_id uuid, partner_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select m.id, m.name, m.slug, m.city, m.phone, m.status, m.created_at, u.email::text,
    s.status, s.trial_ends_at, s.current_period_end, s.quantity, pp.period,
    (select count(*) from public.customers c where c.merchant_id = m.id and c.deleted_at is null),
    (select count(*) from public.loyalty_cards k where k.merchant_id = m.id),
    (select max(t.created_at) from public.loyalty_transactions t where t.merchant_id = m.id),
    count(*) over (), m.partner_id, pa.name
  from public.merchants m
  left join public.subscriptions s on s.merchant_id = m.id
  left join public.plan_prices pp on pp.id = s.price_id
  left join auth.users u on u.id = m.created_by
  left join public.partners pa on pa.id = m.partner_id
  where (p_search is null or m.name ilike '%' || p_search || '%' or m.slug ilike '%' || p_search || '%' or u.email ilike '%' || p_search || '%' or m.phone ilike '%' || p_search || '%')
    and private.in_scope(m.partner_id, p_scope)
    and (p_status is null
      or (p_status = 'suspended' and m.status = 'suspended')
      or (p_status = 'trialing' and s.status = 'trialing')
      or (p_status = 'active' and s.status = 'active')
      or (p_status = 'expired' and s.status in ('expired', 'past_due', 'canceled')))
  order by m.created_at desc
  limit least(p_limit, 200) offset greatest(p_offset, 0);
end $$;
revoke all on function public.admin_merchants(text, text, int, int, text) from public, anon;
grant execute on function public.admin_merchants(text, text, int, int, text) to authenticated;

/**
 * Admin overview by scope. VAYRO's revenue = direct payments + paid partner statements (VAYRO's share).
 * MRR: direct subscriptions (price / months) + partner activations still running (share / months).
 */
drop function public.platform_overview(int);
create or replace function public.platform_overview(p_days int default 30, p_scope text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare since timestamptz; direct boolean; partners boolean;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  p_days := least(greatest(p_days, 7), 365);
  since := date_trunc('day', now()) - make_interval(days => p_days - 1);
  direct := p_scope is null or p_scope in ('all', 'direct');
  partners := p_scope is null or p_scope <> 'direct';
  return jsonb_build_object(
    'merchants_total', (select count(*) from public.merchants m where m.status <> 'closed' and private.in_scope(m.partner_id, p_scope)),
    'merchants_active', (select count(*) from public.subscriptions s join public.merchants m on m.id = s.merchant_id
                          where m.status = 'active' and s.status = 'active' and s.current_period_end > now() and private.in_scope(m.partner_id, p_scope)),
    'merchants_trialing', (select count(*) from public.subscriptions s join public.merchants m on m.id = s.merchant_id where s.status = 'trialing' and s.trial_ends_at > now() and private.in_scope(m.partner_id, p_scope)),
    'merchants_expired', (select count(*) from public.subscriptions s join public.merchants m on m.id = s.merchant_id where s.status in ('expired', 'past_due', 'canceled') and private.in_scope(m.partner_id, p_scope)),
    'merchants_suspended', (select count(*) from public.merchants m where m.status = 'suspended' and private.in_scope(m.partner_id, p_scope)),
    'merchants_new', (select count(*) from public.merchants m where m.created_at >= since and private.in_scope(m.partner_id, p_scope)),
    'customers_total', (select count(*) from public.customers c join public.merchants m on m.id = c.merchant_id where c.deleted_at is null and private.in_scope(m.partner_id, p_scope)),
    'cards_total', (select count(*) from public.loyalty_cards k join public.merchants m on m.id = k.merchant_id where k.status = 'active' and private.in_scope(m.partner_id, p_scope)),
    'wallet_passes', (select count(*) from public.wallet_passes w join public.merchants m on m.id = w.merchant_id where w.removed_at is null and private.in_scope(m.partner_id, p_scope)),
    'transactions_period', (select count(*) from public.loyalty_transactions t join public.merchants m on m.id = t.merchant_id where t.created_at >= since and private.in_scope(m.partner_id, p_scope)),
    'mrr_direct_millimes', case when direct then (select coalesce(sum(p.amount_millimes * s.quantity / p.interval_months), 0)::bigint
                     from public.subscriptions s join public.plan_prices p on p.id = s.price_id join public.merchants m on m.id = s.merchant_id
                     where s.status = 'active' and s.current_period_end > now() and m.partner_id is null) else 0 end,
    'mrr_partners_millimes', case when partners then (select coalesce(sum(a.share_millimes / greatest(a.months, 1)), 0)::bigint
                     from public.partner_activations a where a.status = 'active' and a.period_end > now() and private.in_scope(a.partner_id, coalesce(nullif(p_scope, 'all'), 'partners'))) else 0 end,
    'revenue_direct_period_millimes', case when direct then (select coalesce(sum(py.amount_millimes), 0)::bigint from public.payments py join public.merchants m on m.id = py.merchant_id where py.received_at >= since and m.partner_id is null) else 0 end,
    'revenue_partners_period_millimes', case when partners then (select coalesce(sum(st.due_millimes), 0)::bigint from public.partner_settlements st where st.status = 'paid' and st.paid_at >= since and private.in_scope(st.partner_id, coalesce(nullif(p_scope, 'all'), 'partners'))) else 0 end,
    'revenue_month_millimes', (case when direct then (select coalesce(sum(py.amount_millimes), 0) from public.payments py join public.merchants m on m.id = py.merchant_id where py.received_at >= date_trunc('month', now()) and m.partner_id is null) else 0 end)
                            + (case when partners then (select coalesce(sum(st.due_millimes), 0) from public.partner_settlements st where st.status = 'paid' and st.paid_at >= date_trunc('month', now()) and private.in_scope(st.partner_id, coalesce(nullif(p_scope, 'all'), 'partners'))) else 0 end),
    'partners_due_millimes', case when partners then (select coalesce(sum((private.partner_credit(pa.id) ->> 'open_due')::bigint + (private.partner_credit(pa.id) ->> 'unsettled_share')::bigint), 0)::bigint
                     from public.partners pa where private.in_scope(pa.id, coalesce(nullif(p_scope, 'all'), 'partners'))) else 0 end,
    'partners_overdue', case when partners then (select count(*) from public.partners pa where (private.partner_credit(pa.id) ->> 'overdue_days')::int > 0 and private.in_scope(pa.id, coalesce(nullif(p_scope, 'all'), 'partners'))) else 0 end,
    'expiring_soon', (select count(*) from public.subscriptions s join public.merchants m on m.id = s.merchant_id where private.in_scope(m.partner_id, p_scope)
                       and ((s.status = 'active' and s.current_period_end between now() and now() + interval '7 days') or (s.status = 'trialing' and s.trial_ends_at between now() and now() + interval '3 days'))),
    'open_invoices', case when direct then (select count(*) from public.invoices where status = 'open') else 0 end,
    'signups', (select coalesce(jsonb_agg(jsonb_build_object('day', d::date,
                 'merchants', (select count(*) from public.merchants m where m.created_at::date = d::date and private.in_scope(m.partner_id, p_scope)),
                 'revenue', (case when direct then (select coalesce(sum(py.amount_millimes), 0) from public.payments py join public.merchants m on m.id = py.merchant_id where py.received_at::date = d::date and m.partner_id is null) else 0 end)
                          + (case when partners then (select coalesce(sum(st.due_millimes), 0) from public.partner_settlements st where st.status = 'paid' and st.paid_at::date = d::date and private.in_scope(st.partner_id, coalesce(nullif(p_scope, 'all'), 'partners'))) else 0 end)
               ) order by d), '[]'::jsonb)
                from generate_series(since, date_trunc('day', now()), interval '1 day') d)
  );
end $$;
revoke all on function public.platform_overview(int, text) from public, anon;
grant execute on function public.platform_overview(int, text) to authenticated;
