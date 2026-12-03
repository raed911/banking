-- VAYRO · Partner price list shown to its merchants (billing page + public prices page on the partner's domain).
-- The partner chooses the price it displays for each plan (default: the reference price); VAYRO's share still uses the reference.
alter table public.partner_plans add column if not exists display_millimes bigint check (display_millimes is null or display_millimes between 0 and 100000000);

/** Prices a partner shows publicly: label, months, displayed price. Public on purpose (shown on the partner's own website). */
create or replace function public.partner_public_prices(p_partner_id uuid)
returns table (id uuid, label text, months int, price_millimes bigint)
language sql stable security definer set search_path = '' as $$
  select pp.id, pp.label, pp.months, coalesce(pp.display_millimes, pp.reference_millimes)
  from public.partner_plans pp join public.partners pa on pa.id = pp.partner_id
  where pp.partner_id = p_partner_id and pp.active and pa.status = 'active'
  order by pp.months;
$$;

/** Partner sets the price it displays for one of its plans (null = back to the reference price). */
create or replace function public.partner_set_display_price(p_plan_id uuid, p_price_millimes bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  select partner_id into pid from public.partner_plans where id = p_plan_id;
  if pid is null or not private.is_partner_member(pid) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_price_millimes is not null and (p_price_millimes < 0 or p_price_millimes > 100000000) then raise exception 'invalid_price' using errcode = '22023'; end if;
  update public.partner_plans set display_millimes = p_price_millimes where id = p_plan_id;
end $$;

/** A partner's merchant asks its partner for a plan: the partner gets a notice in its console. */
create or replace function public.merchant_request_partner_plan(p_merchant_id uuid, p_plan_id uuid, p_locations int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m record; pl record;
begin
  if not public.has_merchant_permission(p_merchant_id, 'billing.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  select id, name, partner_id into m from public.merchants where id = p_merchant_id;
  if m.partner_id is null then return jsonb_build_object('error', 'not_partner'); end if;
  select id, label, coalesce(display_millimes, reference_millimes) as price into pl from public.partner_plans where id = p_plan_id and partner_id = m.partner_id and active;
  if pl.id is null then return jsonb_build_object('error', 'invalid_plan'); end if;
  if p_locations is null or p_locations < 1 or p_locations > 100 then return jsonb_build_object('error', 'invalid_locations'); end if;
  if not public.check_rate_limit('partner_plan_request:' || p_merchant_id, 3, 3600) then return jsonb_build_object('error', 'rate_limited'); end if;
  insert into public.partner_notices (partner_id, kind, body) values (m.partner_id, 'plan_request',
    format('%s demande la formule %s pour %s point(s) de vente — %s TND.', m.name, pl.label, p_locations,
      trim(to_char((pl.price * p_locations) / 1000.0, 'FM999999990.###'), '.')));
  perform private.audit(p_merchant_id, 'partner.plan_requested', 'partner_plan', p_plan_id::text, jsonb_build_object('locations', p_locations));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.partner_set_display_price(uuid, bigint), public.merchant_request_partner_plan(uuid, uuid, int) from public, anon;
grant execute on function public.partner_set_display_price(uuid, bigint), public.merchant_request_partner_plan(uuid, uuid, int) to authenticated;
grant execute on function public.partner_public_prices(uuid) to anon, authenticated;
