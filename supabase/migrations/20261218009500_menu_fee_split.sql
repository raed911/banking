-- VAYRO · 0095 · Menu online: the delivery fee is shared 50/50 between the driver and the restaurant (owner's decision).
-- Delivered: the driver collects food + fee from the customer, keeps half the fee (rounded down to 0.010 DT) and hands the
-- restaurant the other half (the remainder of any rounding goes to the restaurant). Failed: no fee is collected, nobody gets
-- a share (the food loss stays 50/50 VAYRO / restaurant and the driver is refunded, as in 0094).
-- VAYRO's commission is unchanged: 10 % of the food only. The restaurant's fee share is informational, not part of VAYRO's net.

alter table public.menu_orders
  add column driver_fee_share_millimes bigint not null default 0 check (driver_fee_share_millimes >= 0),
  add column restaurant_fee_share_millimes bigint not null default 0 check (restaurant_fee_share_millimes >= 0);

-- orders delivered before this rule
update public.menu_orders set driver_fee_share_millimes = (delivery_fee_millimes / 20) * 10,
  restaurant_fee_share_millimes = delivery_fee_millimes - (delivery_fee_millimes / 20) * 10
where kind = 'delivery' and status = 'delivered';

create or replace function private.menu_online_apply(o public.menu_orders, p_to text, p_reason text, p_note text, p_actor uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_vayro bigint;
begin
  if not private.menu_online_can_move(o.kind, o.status, p_to) then
    return jsonb_build_object('ok', false, 'error', case when o.status in ('picked_up', 'delivered', 'failed', 'rejected', 'cancelled') then 'closed' else 'not_allowed' end);
  end if;
  if o.status = p_to then return jsonb_build_object('ok', true, 'status', o.status); end if;
  if p_to = 'out_for_delivery' and o.driver_id is null then return jsonb_build_object('ok', false, 'error', 'no_driver'); end if;
  if p_to = 'failed' and (p_reason is null or p_reason not in ('no_answer', 'refused', 'not_paid', 'wrong_address', 'other')) then
    return jsonb_build_object('ok', false, 'error', 'reason_required');
  end if;
  v_vayro := coalesce(o.food_millimes, 0) / 2;
  update public.menu_orders set status = p_to, handled_by = coalesce(p_actor, handled_by),
    accepted_at = case when p_to <> 'rejected' then coalesce(accepted_at, now()) else accepted_at end,
    ready_at = case when p_to in ('ready', 'picked_up') then coalesce(ready_at, now()) else ready_at end,
    out_at = case when p_to = 'out_for_delivery' then now() else out_at end,
    -- going out = the driver paid the restaurant for the food
    driver_paid_millimes = case when p_to = 'out_for_delivery' then food_millimes else driver_paid_millimes end,
    driver_paid_at = case when p_to = 'out_for_delivery' then now() else driver_paid_at end,
    closed_at = case when p_to in ('picked_up', 'delivered', 'failed', 'rejected', 'cancelled') then now() else closed_at end,
    cancelled_at = case when p_to = 'cancelled' then now() else cancelled_at end,
    reject_reason = case when p_to = 'rejected' then nullif(btrim(coalesce(p_note, '')), '') else reject_reason end,
    collected_millimes = case when p_to in ('picked_up', 'delivered') then total_millimes when p_to = 'failed' then 0 else collected_millimes end,
    commission_millimes = case when p_to in ('picked_up', 'delivered') then round(food_millimes * commission_rate)::bigint else 0 end,
    fail_reason = case when p_to = 'failed' then p_reason else fail_reason end,
    fail_note = case when p_to = 'failed' then nullif(btrim(coalesce(p_note, '')), '') else fail_note end,
    failed_loss_millimes = case when p_to = 'failed' then food_millimes else 0 end,
    vayro_loss_millimes = case when p_to = 'failed' then v_vayro else 0 end,
    merchant_loss_millimes = case when p_to = 'failed' then food_millimes - v_vayro else 0 end,
    driver_refund_millimes = case when p_to = 'failed' then coalesce(driver_paid_millimes, food_millimes) else 0 end,
    -- the delivery fee is shared: half for the driver (to 0.010 DT), the rest for the restaurant; nothing when not delivered
    driver_fee_share_millimes = case when p_to = 'delivered' then (delivery_fee_millimes / 20) * 10 else 0 end,
    restaurant_fee_share_millimes = case when p_to = 'delivered' then delivery_fee_millimes - (delivery_fee_millimes / 20) * 10 else 0 end
  where id = o.id;
  if p_to in ('picked_up', 'delivered', 'failed', 'rejected', 'cancelled') then delete from public.menu_driver_positions where order_id = o.id; end if;
  return jsonb_build_object('ok', true, 'status', p_to);
end $$;

create or replace function public.menu_driver_board(p_merchant_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s public.menu_settings; m public.merchants;
begin
  if uid is null or not private.menu_is_driver(p_merchant_id, uid) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select * into s from public.menu_settings where merchant_id = p_merchant_id;
  select * into m from public.merchants where id = p_merchant_id;
  return jsonb_build_object('ok', true,
    'merchant', jsonb_build_object('name', m.name, 'phone', private.menu_contact_phone(m.id)),
    'store', case when s.store_lat is null then null else jsonb_build_object('lat', s.store_lat, 'lng', s.store_lng) end,
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'number', o.number, 'status', o.status, 'mine', o.driver_id = uid, 'created_at', o.created_at,
        'customer_name', o.customer_name, 'customer_phone', o.customer_phone, 'address', o.address, 'address_notes', o.address_notes,
        'notes', o.notes, 'lat', o.lat, 'lng', o.lng, 'km', o.distance_km, 'food', o.food_millimes, 'fee', o.delivery_fee_millimes,
        'total', o.total_millimes,
        'driver_fee', (o.delivery_fee_millimes / 20) * 10, 'restaurant_fee', o.delivery_fee_millimes - (o.delivery_fee_millimes / 20) * 10, 'fail_reason', o.fail_reason, 'closed_at', o.closed_at, 'driver_refund', o.driver_refund_millimes,
        'refunded', o.driver_refunded_at is not null,
        'items', (select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty, 'options', i.options) order by i.position), '[]'::jsonb)
                  from public.menu_order_items i where i.order_id = o.id)) order by o.created_at)
      from public.menu_orders o
      where o.merchant_id = p_merchant_id and o.kind = 'delivery' and (
        (o.driver_id = uid and o.status in ('accepted', 'preparing', 'ready', 'out_for_delivery'))
        or (o.driver_id is null and o.status in ('accepted', 'preparing', 'ready'))
        or (o.driver_id = uid and o.status in ('delivered', 'failed') and o.closed_at > now() - interval '18 hours'))), '[]'::jsonb));
end $$;

create or replace function private.menu_statement(p_merchant uuid, p_month date)
returns jsonb language sql stable security definer set search_path = '' as $$
  with bounds as (
    select (date_trunc('month', p_month)::timestamp at time zone 'Africa/Tunis') as a,
           ((date_trunc('month', p_month) + interval '1 month')::timestamp at time zone 'Africa/Tunis') as b
  ), o as (
    select * from public.menu_orders, bounds
    where merchant_id = p_merchant and kind <> 'table' and status in ('picked_up', 'delivered', 'failed') and closed_at >= bounds.a and closed_at < bounds.b
  )
  select jsonb_build_object(
    'month', to_char(date_trunc('month', p_month), 'YYYY-MM'),
    'completed', count(*) filter (where status in ('picked_up', 'delivered')),
    'pickup', count(*) filter (where status = 'picked_up'),
    'delivered', count(*) filter (where status = 'delivered'),
    'failed', count(*) filter (where status = 'failed'),
    'food', coalesce(sum(food_millimes) filter (where status in ('picked_up', 'delivered')), 0),
    'delivery_fees', coalesce(sum(delivery_fee_millimes) filter (where status = 'delivered'), 0),
    'driver_fee_share', coalesce(sum(driver_fee_share_millimes), 0),
    'restaurant_fee_share', coalesce(sum(restaurant_fee_share_millimes), 0),
    'commission', coalesce(sum(commission_millimes), 0),
    'failed_loss', coalesce(sum(failed_loss_millimes), 0),
    'vayro_loss', coalesce(sum(vayro_loss_millimes), 0),
    'merchant_loss', coalesce(sum(merchant_loss_millimes), 0),
    'net', coalesce(sum(commission_millimes), 0) - coalesce(sum(vayro_loss_millimes), 0))
  from o;
$$;

create or replace function public.menu_online_statement(p_merchant_id uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.has_merchant_permission(p_merchant_id, 'settings.manage') or public.has_merchant_permission(p_merchant_id, 'billing.manage')
          or public.is_platform_admin()) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  return private.menu_statement(p_merchant_id, coalesce(p_month, current_date)) || jsonb_build_object('ok', true,
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'kind', o.kind, 'status', o.status, 'closed_at', o.closed_at,
        'customer_name', o.customer_name, 'food', o.food_millimes, 'fee', o.delivery_fee_millimes, 'driver_fee', o.driver_fee_share_millimes, 'restaurant_fee', o.restaurant_fee_share_millimes, 'commission', o.commission_millimes,
        'vayro_loss', o.vayro_loss_millimes, 'fail_reason', o.fail_reason, 'driver_refund', o.driver_refund_millimes,
        'refunded', o.driver_refunded_at is not null) order by o.closed_at desc)
      from public.menu_orders o
      where o.merchant_id = p_merchant_id and o.kind <> 'table' and o.status in ('picked_up', 'delivered', 'failed')
        and o.closed_at >= (date_trunc('month', coalesce(p_month, current_date))::timestamp at time zone 'Africa/Tunis')
        and o.closed_at < ((date_trunc('month', coalesce(p_month, current_date)) + interval '1 month')::timestamp at time zone 'Africa/Tunis')), '[]'::jsonb));
end $$;
