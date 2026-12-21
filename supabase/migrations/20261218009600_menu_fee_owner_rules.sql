-- VAYRO · 0096 · Menu online, owner's correction (replaces the 50/50 fee split of 0095):
--  · delivered: the driver keeps the WHOLE delivery fee;
--  · failed (customer did not take / pay): no fee was paid, so the restaurant gives the driver half of the fee (rounded down
--    to 0.010 DT) on top of refunding the food he paid; the food loss stays 50/50 VAYRO / restaurant (0094);
--  · VAYRO's commission is unchanged: 10 % of the food of picked-up / delivered orders.
-- Delivery prices are the restaurant's own: no 3 DT / 3 km / 0.500 DT defaults, and delivery cannot be switched on until they
-- are filled in. Restaurants that already set up online ordering keep their values.

alter table public.menu_orders
  add column driver_compensation_millimes bigint not null default 0 check (driver_compensation_millimes >= 0),
  drop column restaurant_fee_share_millimes;

update public.menu_orders set driver_fee_share_millimes = delivery_fee_millimes, driver_compensation_millimes = 0
where kind = 'delivery' and status = 'delivered';
update public.menu_orders set driver_fee_share_millimes = (delivery_fee_millimes / 20) * 10, driver_compensation_millimes = (delivery_fee_millimes / 20) * 10
where kind = 'delivery' and status = 'failed';

alter table public.menu_settings
  alter column delivery_base_fee_millimes drop default, alter column delivery_base_fee_millimes drop not null,
  alter column delivery_base_km drop default, alter column delivery_base_km drop not null,
  alter column delivery_per_km_millimes drop default, alter column delivery_per_km_millimes drop not null;

-- menus that never set up online ordering: their fee fields start empty
update public.menu_settings set delivery_base_fee_millimes = null, delivery_base_km = null, delivery_per_km_millimes = null
where not online_enabled and not delivery_enabled and store_lat is null;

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
    -- delivered: the whole fee is the driver's. Failed: no fee was paid, the restaurant gives the driver half of it (to 0.010 DT)
    driver_fee_share_millimes = case when p_to = 'delivered' then delivery_fee_millimes when p_to = 'failed' then (delivery_fee_millimes / 20) * 10 else 0 end,
    driver_compensation_millimes = case when p_to = 'failed' then (delivery_fee_millimes / 20) * 10 else 0 end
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
        'driver_fee', o.delivery_fee_millimes, 'half_fee', (o.delivery_fee_millimes / 20) * 10, 'compensation', o.driver_compensation_millimes, 'fail_reason', o.fail_reason, 'closed_at', o.closed_at, 'driver_refund', o.driver_refund_millimes,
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
    'driver_refunds', coalesce(sum(driver_refund_millimes), 0),
    'driver_compensation', coalesce(sum(driver_compensation_millimes), 0),
    'owed_to_drivers', coalesce(sum(driver_refund_millimes + driver_compensation_millimes), 0),
    'owed_to_drivers_open', coalesce(sum(driver_refund_millimes + driver_compensation_millimes) filter (where driver_refunded_at is null), 0),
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
        'customer_name', o.customer_name, 'food', o.food_millimes, 'fee', o.delivery_fee_millimes, 'driver_fee', o.driver_fee_share_millimes, 'compensation', o.driver_compensation_millimes, 'commission', o.commission_millimes,
        'vayro_loss', o.vayro_loss_millimes, 'fail_reason', o.fail_reason, 'driver_refund', o.driver_refund_millimes,
        'refunded', o.driver_refunded_at is not null) order by o.closed_at desc)
      from public.menu_orders o
      where o.merchant_id = p_merchant_id and o.kind <> 'table' and o.status in ('picked_up', 'delivered', 'failed')
        and o.closed_at >= (date_trunc('month', coalesce(p_month, current_date))::timestamp at time zone 'Africa/Tunis')
        and o.closed_at < ((date_trunc('month', coalesce(p_month, current_date)) + interval '1 month')::timestamp at time zone 'Africa/Tunis')), '[]'::jsonb));
end $$;

create or replace function public.menu_public(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.merchants; s public.menu_settings; v_entitled boolean;
begin
  select * into m from public.merchants where slug = lower(btrim(coalesce(p_slug, ''))) and status = 'active';
  if not found then return null; end if;
  select * into s from public.menu_settings where merchant_id = m.id;
  if not found or not s.enabled then return null; end if;
  v_entitled := private.merchant_is_entitled(m.id);
  return jsonb_build_object(
    'merchant', jsonb_build_object('id', m.id, 'slug', m.slug, 'name', m.name, 'logo_path', m.logo_path, 'brand_color', m.brand_color),
    'settings', jsonb_build_object('name', s.name, 'tagline', s.tagline, 'theme', s.theme, 'currency', s.currency,
                                   'ordering', s.ordering_enabled and v_entitled),
    'online', jsonb_build_object(
      'enabled', s.online_enabled and v_entitled and (s.pickup_enabled or (s.delivery_enabled and s.store_lat is not null and s.delivery_base_fee_millimes is not null and s.delivery_base_km is not null and s.delivery_per_km_millimes is not null)),
      'pickup', s.pickup_enabled,
      'delivery', s.delivery_enabled and s.store_lat is not null and s.delivery_base_fee_millimes is not null and s.delivery_base_km is not null and s.delivery_per_km_millimes is not null,
      'store', case when s.store_lat is null then null else jsonb_build_object('lat', s.store_lat, 'lng', s.store_lng) end,
      'base_fee', s.delivery_base_fee_millimes, 'base_km', s.delivery_base_km, 'per_km', s.delivery_per_km_millimes,
      'max_km', s.delivery_max_km, 'min_order', s.min_order_millimes, 'phone', private.menu_contact_phone(m.id)),
    'tables', coalesce((select jsonb_agg(t.number order by t.number) from public.menu_tables t where t.merchant_id = m.id and t.active), '[]'::jsonb),
    'dishes', coalesce((select jsonb_agg(jsonb_build_object(
        'key', d.key, 'category', d.category, 'name', d.name, 'description', d.description, 'price', d.price_millimes,
        'kcal', d.kcal, 'spicy', d.spicy, 'prep_minutes', d.prep_minutes, 'allergens', to_jsonb(d.allergens), 'popular', d.popular,
        'model_url', d.model_url, 'ios_model_url', d.ios_model_url, 'image_url', d.image_url, 'options', d.options) order by d.sort, d.created_at)
      from public.menu_dishes d where d.merchant_id = m.id and d.available), '[]'::jsonb)
  );
end $$;

create or replace function public.menu_delivery_quote(p_slug text, p_lat double precision, p_lng double precision)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.merchants; s public.menu_settings; v_straight double precision; v_km numeric;
begin
  select * into m from public.merchants where slug = lower(btrim(coalesce(p_slug, ''))) and status = 'active';
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into s from public.menu_settings where merchant_id = m.id;
  if not found or not s.enabled or not s.online_enabled or not s.delivery_enabled or s.store_lat is null
     or not (s.delivery_base_fee_millimes is not null and s.delivery_base_km is not null and s.delivery_per_km_millimes is not null) then
    return jsonb_build_object('ok', false, 'error', 'delivery_closed');
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;
  v_straight := private.menu_km(s.store_lat, s.store_lng, p_lat, p_lng);
  v_km := private.menu_road_km(v_straight);
  if v_straight > s.delivery_max_km then
    return jsonb_build_object('ok', false, 'error', 'out_of_zone', 'km', v_km, 'max_km', s.delivery_max_km);
  end if;
  return jsonb_build_object('ok', true, 'km', v_km, 'straight_km', round(v_straight::numeric, 2),
    'fee', private.menu_delivery_fee(v_km, s.delivery_base_fee_millimes, s.delivery_base_km, s.delivery_per_km_millimes));
end $$;

create or replace function public.menu_place_online_order(
  p_slug text, p_kind text, p_items jsonb, p_name text, p_phone text,
  p_lat double precision default null, p_lng double precision default null, p_address text default null,
  p_address_notes text default null, p_notes text default null, p_lang text default 'fr')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m public.merchants; s public.menu_settings; priced jsonb; it jsonb; v_food bigint; v_fee bigint := 0; v_km numeric; v_straight double precision;
  v_no int; v_id uuid; v_token text; i int := 0;
begin
  select * into m from public.merchants where slug = lower(btrim(coalesce(p_slug, ''))) and status = 'active';
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into s from public.menu_settings where merchant_id = m.id;
  if not found or not s.enabled then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not s.online_enabled or not private.merchant_is_entitled(m.id) then return jsonb_build_object('ok', false, 'error', 'online_closed'); end if;
  if p_kind = 'pickup' and not s.pickup_enabled then return jsonb_build_object('ok', false, 'error', 'pickup_closed'); end if;
  if p_kind = 'delivery' and (not s.delivery_enabled or s.store_lat is null or not (s.delivery_base_fee_millimes is not null and s.delivery_base_km is not null and s.delivery_per_km_millimes is not null)) then return jsonb_build_object('ok', false, 'error', 'delivery_closed'); end if;
  if p_kind is null or p_kind not in ('pickup', 'delivery') then return jsonb_build_object('ok', false, 'error', 'validation'); end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 80 or coalesce(p_phone, '') !~ '^\+[1-9][0-9]{6,14}$'
     or char_length(coalesce(p_notes, '')) > 300 or char_length(coalesce(p_address, '')) > 200 or char_length(coalesce(p_address_notes, '')) > 200 then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;
  -- abuse guard: per phone (3 open orders here, 10 a day everywhere) and per business (300 an hour)
  if (select count(*) from public.menu_orders where merchant_id = m.id and customer_phone = p_phone
        and status in ('new', 'accepted', 'preparing', 'ready', 'out_for_delivery')) >= 3
     or (select count(*) from public.menu_orders where customer_phone = p_phone and created_at > now() - interval '1 day') >= 10 then
    return jsonb_build_object('ok', false, 'error', 'too_many_phone');
  end if;
  if (select count(*) from public.menu_orders where merchant_id = m.id and created_at > now() - interval '1 hour') >= 300 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;

  priced := private.menu_price_items(m.id, p_items);
  if not (priced ->> 'ok')::boolean then return priced; end if;
  v_food := (priced ->> 'total')::bigint;
  if s.min_order_millimes is not null and v_food < s.min_order_millimes then
    return jsonb_build_object('ok', false, 'error', 'min_order', 'min_order', s.min_order_millimes);
  end if;

  if p_kind = 'delivery' then
    if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
      return jsonb_build_object('ok', false, 'error', 'location_required');
    end if;
    v_straight := private.menu_km(s.store_lat, s.store_lng, p_lat, p_lng);
    v_km := private.menu_road_km(v_straight);
    if v_straight > s.delivery_max_km then return jsonb_build_object('ok', false, 'error', 'out_of_zone', 'km', v_km, 'max_km', s.delivery_max_km); end if;
    v_fee := private.menu_delivery_fee(v_km, s.delivery_base_fee_millimes, s.delivery_base_km, s.delivery_per_km_millimes);
  end if;

  perform pg_advisory_xact_lock(hashtextextended('menu_order:' || m.id::text, 0));
  select coalesce(max(number), 100) + 1 into v_no from public.menu_orders where merchant_id = m.id and created_at > now() - interval '1 day';
  v_token := encode(extensions.gen_random_bytes(16), 'hex');
  insert into public.menu_orders (merchant_id, number, kind, table_no, notes, total_millimes, food_millimes, delivery_fee_millimes, distance_km,
                                  lang, tracking_token, customer_name, customer_phone, address, address_notes, lat, lng, commission_rate)
  values (m.id, v_no, p_kind, null, nullif(btrim(coalesce(p_notes, '')), ''), v_food + v_fee, v_food, v_fee, v_km,
          case when p_lang in ('fr', 'ar', 'en') then p_lang else 'fr' end, v_token, btrim(p_name), p_phone,
          case when p_kind = 'delivery' then nullif(btrim(coalesce(p_address, '')), '') end,
          case when p_kind = 'delivery' then nullif(btrim(coalesce(p_address_notes, '')), '') end,
          case when p_kind = 'delivery' then p_lat end, case when p_kind = 'delivery' then p_lng end,
          private.menu_commission_rate())
  returning id into v_id;
  for it in select * from jsonb_array_elements(priced -> 'lines') loop
    insert into public.menu_order_items (order_id, merchant_id, dish_id, dish_key, name, qty, unit_price_millimes, options, position)
    values (v_id, m.id, (it ->> 'dish_id')::uuid, it ->> 'key', it -> 'name', (it ->> 'qty')::int, (it ->> 'price')::bigint, it -> 'options', i);
    i := i + 1;
  end loop;
  return jsonb_build_object('ok', true, 'id', v_id, 'number', v_no, 'token', v_token, 'food', v_food, 'fee', v_fee, 'total', v_food + v_fee, 'km', v_km);
end $$;

create or replace function public.menu_save_online_settings(p_merchant_id uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_merchant_permission(p_merchant_id, 'settings.manage') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if not private.merchant_is_entitled(p_merchant_id) then return jsonb_build_object('ok', false, 'error', 'subscription_inactive'); end if;
  if jsonb_typeof(p) is distinct from 'object' then return jsonb_build_object('ok', false, 'error', 'validation'); end if;
  if coalesce((p ->> 'delivery_enabled')::boolean, false) and (p ->> 'store_lat') is null then
    return jsonb_build_object('ok', false, 'error', 'store_location_required');
  end if;
  -- the restaurant sets its own delivery prices: no delivery until they are filled in
  if coalesce((p ->> 'delivery_enabled')::boolean, false)
     and (nullif(p ->> 'base_fee', '') is null or nullif(p ->> 'base_km', '') is null or nullif(p ->> 'per_km', '') is null) then
    return jsonb_build_object('ok', false, 'error', 'delivery_fees_required');
  end if;
  begin
    update public.menu_settings set
      online_enabled = coalesce((p ->> 'online_enabled')::boolean, false),
      pickup_enabled = coalesce((p ->> 'pickup_enabled')::boolean, false),
      delivery_enabled = coalesce((p ->> 'delivery_enabled')::boolean, false),
      store_lat = (p ->> 'store_lat')::double precision, store_lng = (p ->> 'store_lng')::double precision,
      contact_phone = nullif(p ->> 'contact_phone', ''),
      delivery_base_fee_millimes = nullif(p ->> 'base_fee', '')::bigint,
      delivery_base_km = nullif(p ->> 'base_km', '')::numeric,
      delivery_per_km_millimes = nullif(p ->> 'per_km', '')::bigint,
      delivery_max_km = coalesce((p ->> 'max_km')::numeric, 10),
      min_order_millimes = (p ->> 'min_order')::bigint
    where merchant_id = p_merchant_id;
    if not found then return jsonb_build_object('ok', false, 'error', 'menu_not_set_up'); end if;
  exception when check_violation or invalid_text_representation or numeric_value_out_of_range then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end;
  if coalesce((p ->> 'delivery_enabled')::boolean, false) then perform private.menu_ensure_driver_role(p_merchant_id); end if;
  return jsonb_build_object('ok', true);
end $$;
