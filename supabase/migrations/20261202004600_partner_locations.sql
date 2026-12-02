-- VAYRO · 0046 · Points of sale in partner activations. Extra points of sale are never free: VAYRO's share is
-- share_percent × reference price × number of points of sale, whatever price the partner sells at (a discount on the
-- second branch is the partner's own choice and cost). Only a total below ONE reference price waits for VAYRO's approval.
alter table public.partner_activations add column locations int not null default 1 check (locations between 1 and 100);

-- what an activation weighs on the credit: the sale price, or VAYRO's share when the partner sold below it
create or replace function private.partner_credit(p_partner_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'limit', p.credit_limit_millimes,
    'used', coalesce((select sum(greatest(a.sale_millimes, a.share_millimes)) from public.partner_activations a left join public.partner_settlements s on s.id = a.settlement_id
                      where a.partner_id = p.id and a.status = 'active' and (a.settlement_id is null or s.status = 'open')), 0),
    'unsettled_sales', coalesce((select sum(sale_millimes) from public.partner_activations where partner_id = p.id and status = 'active' and settlement_id is null), 0),
    'unsettled_share', coalesce((select sum(share_millimes) from public.partner_activations where partner_id = p.id and status = 'active' and settlement_id is null), 0),
    'open_due', coalesce((select sum(due_millimes) from public.partner_settlements where partner_id = p.id and status = 'open'), 0),
    'overdue_days', coalesce((select max(extract(day from now() - due_at))::int from public.partner_settlements where partner_id = p.id and status = 'open' and due_at < now()), 0),
    'pending_approvals', (select count(*) from public.partner_activations where partner_id = p.id and status = 'pending_approval'))
  from public.partners p where p.id = p_partner_id;
$$;

/** Extends the merchant's subscription by the activation's months, with the activation's number of points of sale. */
create or replace function private.apply_partner_activation(p_activation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.partner_activations; s public.subscriptions; start_at timestamptz; plan_id uuid;
begin
  select * into a from public.partner_activations where id = p_activation_id;
  select * into s from public.subscriptions where merchant_id = a.merchant_id for update;
  start_at := greatest(now(), coalesce(case when s.status in ('active', 'past_due') then s.current_period_end end, now()));
  if s.id is null then
    select id into plan_id from public.plans where key = 'pro' and is_active order by sort limit 1;
    insert into public.subscriptions (merchant_id, plan_id, status, quantity, current_period_start, current_period_end, provider, notes)
    values (a.merchant_id, plan_id, 'active', a.locations, start_at, start_at + make_interval(months => a.months), 'partner', 'Activation partenaire');
  else
    update public.subscriptions set status = 'active', quantity = a.locations, current_period_start = start_at, current_period_end = start_at + make_interval(months => a.months), provider = 'partner'
    where id = s.id;
  end if;
  update public.partner_activations set period_start = start_at, period_end = start_at + make_interval(months => a.months) where id = a.id;
end $$;

drop function if exists public.partner_activate(uuid, uuid, bigint, text);
create or replace function public.partner_activate(p_merchant_id uuid, p_plan_id uuid, p_sale_millimes bigint default null, p_note text default null, p_locations int default 1)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.merchants; p public.partners; pl public.partner_plans; sale bigint; credit jsonb; aid uuid; pending boolean; ref_total bigint; share bigint;
begin
  select * into m from public.merchants where id = p_merchant_id;
  if not found or m.partner_id is null or not private.can_manage_partner(m.partner_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select * into p from public.partners where id = m.partner_id for update;
  if p.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'partner_suspended'); end if;
  select * into pl from public.partner_plans where id = p_plan_id and partner_id = p.id and active;
  if not found then return jsonb_build_object('ok', false, 'error', 'plan_not_found'); end if;
  if p_locations is null or p_locations < 1 or p_locations > 100 then return jsonb_build_object('ok', false, 'error', 'invalid_locations'); end if;
  ref_total := pl.reference_millimes * p_locations;
  share := round(ref_total * p.share_percent / 100);           -- VAYRO's share: every point of sale, in full
  sale := coalesce(p_sale_millimes, ref_total);
  if sale <= 0 or sale > 100000000 then return jsonb_build_object('ok', false, 'error', 'invalid_price'); end if;
  credit := private.partner_credit(p.id);
  if (credit ->> 'overdue_days')::int >= 10 then return jsonb_build_object('ok', false, 'error', 'payment_overdue'); end if;
  if (credit ->> 'used')::bigint + greatest(sale, share) > p.credit_limit_millimes then return jsonb_build_object('ok', false, 'error', 'credit_exhausted', 'available', p.credit_limit_millimes - (credit ->> 'used')::bigint); end if;
  pending := sale < pl.reference_millimes;                      -- below one point of sale's reference: VAYRO decides
  insert into public.partner_activations (partner_id, merchant_id, plan_id, months, locations, sale_millimes, reference_millimes, share_millimes, status, note, created_by)
  values (p.id, m.id, pl.id, pl.months, p_locations, sale, ref_total, share, case when pending then 'pending_approval' else 'active' end, nullif(trim(coalesce(p_note, '')), ''), auth.uid())
  returning id into aid;
  if pending then
    perform private.audit(m.id, 'partner.price_requested', 'partner_activation', aid::text, jsonb_build_object('sale', sale, 'reference', ref_total, 'locations', p_locations), 'user');
    return jsonb_build_object('ok', true, 'pending', true, 'id', aid);
  end if;
  perform private.apply_partner_activation(aid);
  perform private.audit(m.id, 'partner.activated', 'partner_activation', aid::text, jsonb_build_object('sale', sale, 'months', pl.months, 'locations', p_locations, 'by', 'partner'), 'user');
  if (private.partner_credit(p.id) ->> 'used')::bigint >= p.credit_limit_millimes then perform private.close_partner_statement(p.id, 'credit_used'); end if;
  return jsonb_build_object('ok', true, 'pending', false, 'id', aid);
end $$;
revoke all on function public.partner_activate(uuid, uuid, bigint, text, int) from public, anon;
grant execute on function public.partner_activate(uuid, uuid, bigint, text, int) to authenticated;

/** VAYRO approves or rejects a below-reference price (credit weighed like an activation). */
create or replace function public.admin_decide_partner_price(p_activation_id uuid, p_approve boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.partner_activations; credit jsonb; lim bigint;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into a from public.partner_activations where id = p_activation_id for update;
  if not found or a.status <> 'pending_approval' then return jsonb_build_object('ok', false, 'error', 'not_pending'); end if;
  if p_approve then
    credit := private.partner_credit(a.partner_id);
    select credit_limit_millimes into lim from public.partners where id = a.partner_id;
    if (credit ->> 'used')::bigint + greatest(a.sale_millimes, a.share_millimes) > lim then return jsonb_build_object('ok', false, 'error', 'credit_exhausted'); end if;
  end if;
  update public.partner_activations set status = case when p_approve then 'active' else 'rejected' end, decided_by = auth.uid(), decided_at = now() where id = a.id;
  if p_approve then perform private.apply_partner_activation(a.id); end if;
  perform private.audit(a.merchant_id, case when p_approve then 'partner.price_approved' else 'partner.price_rejected' end, 'partner_activation', a.id::text, jsonb_build_object('sale', a.sale_millimes), 'admin');
  return jsonb_build_object('ok', true);
end $$;

-- the partner sees each business's points of sale (paid / in use)
drop function if exists public.partner_merchants(uuid);
create function public.partner_merchants(p_partner_id uuid)
returns table (merchant_id uuid, name text, slug text, status public.merchant_status, city text, created_at timestamptz, sub_status public.subscription_status, trial_ends_at timestamptz, period_end timestamptz, owner_email text, locations_paid int, locations_used int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_manage_partner(p_partner_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select m.id, m.name, m.slug, m.status, m.city, m.created_at, s.status, s.trial_ends_at, s.current_period_end,
    (select u.email::text from public.merchant_members mm join public.roles r on r.id = mm.role_id join auth.users u on u.id = mm.user_id
      where mm.merchant_id = m.id and r.key = 'owner' and not mm.is_support order by mm.created_at limit 1),
    coalesce(s.quantity, 1), (select count(*)::int from public.locations l where l.merchant_id = m.id and l.is_active)
  from public.merchants m left join public.subscriptions s on s.merchant_id = m.id
  where m.partner_id = p_partner_id order by m.created_at desc;
end $$;
revoke all on function public.partner_merchants(uuid) from public, anon;
grant execute on function public.partner_merchants(uuid) to authenticated;
