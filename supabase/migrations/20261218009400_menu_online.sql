-- VAYRO · 0094 · Menu online: orders from home (the restaurant's link in its Instagram bio), pickup or home delivery
-- with the restaurant's own drivers ("Livreur" role), live driver tracking for the customer, and VAYRO's commission.
--
-- Online flow:  new (received) → accepted → preparing → ready → picked_up                     (pickup)
--                                                         → out_for_delivery → delivered | failed (delivery)
--               new → rejected;  accepted / preparing / ready → cancelled.
-- Table orders (0093) keep their own flow and carry no commission.
--
-- Money (cash only, millimes): the driver pays the restaurant the FOOD amount when he picks the order up and collects
-- food + delivery fee from the customer (the delivery fee is his). When a delivery fails (customer did not take / pay),
-- the restaurant gives the driver his food money back and the food loss is shared 50/50 between the restaurant and VAYRO.
-- VAYRO's commission: 10 % of the FOOD amount (never the delivery fee) of every completed online order (picked up or delivered).
-- Fees and distances are computed here, from the restaurant's settings; nothing the phone sends is trusted.

-- ───────── settings ─────────

alter table public.menu_settings
  add column online_enabled boolean not null default false,          -- orders from the online link (pickup / delivery)
  add column pickup_enabled boolean not null default true,
  add column delivery_enabled boolean not null default false,
  add column store_lat double precision check (store_lat between -90 and 90),
  add column store_lng double precision check (store_lng between -180 and 180),
  add column contact_phone text check (contact_phone ~ '^\+[1-9][0-9]{6,14}$'),
  add column delivery_base_fee_millimes bigint not null default 3000 check (delivery_base_fee_millimes between 0 and 100000),
  add column delivery_base_km numeric(4, 1) not null default 3 check (delivery_base_km between 0 and 50),
  add column delivery_per_km_millimes bigint not null default 500 check (delivery_per_km_millimes between 0 and 20000),
  add column delivery_max_km numeric(4, 1) not null default 10 check (delivery_max_km between 0.5 and 50),
  add column min_order_millimes bigint check (min_order_millimes between 0 and 10000000),
  add constraint menu_settings_store_pair check ((store_lat is null) = (store_lng is null));

-- ───────── orders ─────────

alter table public.menu_orders drop constraint menu_orders_status_check;
alter table public.menu_orders alter column table_no drop not null;
alter table public.menu_orders
  add column kind text not null default 'table' check (kind in ('table', 'pickup', 'delivery')),
  add constraint menu_orders_status_check check (status in (
    'new', 'confirmed', 'preparing', 'served', 'paid', 'cancelled',                        -- table
    'accepted', 'ready', 'out_for_delivery', 'delivered', 'picked_up', 'rejected', 'failed')),  -- online
  add constraint menu_orders_table_kind check ((kind = 'table') = (table_no is not null)),
  add column tracking_token text unique check (tracking_token ~ '^[a-f0-9]{32}$'),
  add column customer_name text check (char_length(customer_name) between 1 and 80),
  add column customer_phone text check (customer_phone ~ '^\+[1-9][0-9]{6,14}$'),
  add column address text check (char_length(address) <= 200),
  add column address_notes text check (char_length(address_notes) <= 200),
  add column lat double precision check (lat between -90 and 90),
  add column lng double precision check (lng between -180 and 180),
  add column distance_km numeric(5, 1) check (distance_km >= 0),          -- road estimate (straight line × road factor)
  add column food_millimes bigint check (food_millimes >= 0),             -- the dishes; total = food + delivery fee
  add column delivery_fee_millimes bigint not null default 0 check (delivery_fee_millimes >= 0),
  add column commission_rate numeric(4, 3) not null default 0 check (commission_rate between 0 and 0.5),
  add column commission_millimes bigint not null default 0 check (commission_millimes >= 0),
  add column driver_id uuid references auth.users (id) on delete set null,
  add column assigned_at timestamptz,
  add column accepted_at timestamptz,
  add column ready_at timestamptz,
  add column out_at timestamptz,
  add column closed_at timestamptz,                                       -- delivered / picked up / failed / rejected
  add column reject_reason text check (char_length(reject_reason) <= 200),
  add column fail_reason text check (fail_reason in ('no_answer', 'refused', 'not_paid', 'wrong_address', 'other')),
  add column fail_note text check (char_length(fail_note) <= 200),
  add column driver_paid_millimes bigint check (driver_paid_millimes >= 0),       -- what the driver paid the restaurant at pickup
  add column driver_paid_at timestamptz,
  add column collected_millimes bigint check (collected_millimes >= 0),           -- what the driver collected from the customer
  add column failed_loss_millimes bigint not null default 0 check (failed_loss_millimes >= 0),
  add column vayro_loss_millimes bigint not null default 0 check (vayro_loss_millimes >= 0),
  add column merchant_loss_millimes bigint not null default 0 check (merchant_loss_millimes >= 0),
  add column driver_refund_millimes bigint not null default 0 check (driver_refund_millimes >= 0), -- the restaurant gives it back to the driver
  add column driver_refunded_at timestamptz,
  add constraint menu_orders_online_fields check (kind = 'table' or (customer_name is not null and customer_phone is not null and tracking_token is not null and food_millimes is not null)),
  add constraint menu_orders_delivery_fields check (kind <> 'delivery' or (lat is not null and lng is not null));

create index menu_orders_online_idx on public.menu_orders (merchant_id, kind, closed_at) where kind <> 'table';
create index menu_orders_driver_idx on public.menu_orders (driver_id, status) where driver_id is not null;
create index menu_orders_phone_idx on public.menu_orders (customer_phone, created_at desc) where customer_phone is not null;

-- The driver's last position during an active delivery (one row per order, removed when the delivery ends).
create table public.menu_driver_positions (
  order_id uuid primary key references public.menu_orders (id) on delete cascade,
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  driver_id uuid not null references auth.users (id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy_m int check (accuracy_m between 0 and 100000),
  updated_at timestamptz not null default now()
);
create index menu_driver_positions_merchant_idx on public.menu_driver_positions (merchant_id);
alter table public.menu_driver_positions enable row level security; alter table public.menu_driver_positions force row level security;
grant all on public.menu_driver_positions to service_role;
grant select on public.menu_driver_positions to authenticated;
-- the restaurant's staff and the driver himself; the customer reads it only through menu_track(token)
create policy "staff and driver read positions" on public.menu_driver_positions for select to authenticated
  using (driver_id = (select auth.uid()) or (select public.has_merchant_permission(merchant_id, 'cards.earn'))
         or (select public.has_merchant_permission(merchant_id, 'settings.manage')) or (select public.is_platform_admin()));

-- ───────── pure rules (mirrored in src/lib/menu/delivery.ts) ─────────

/** Straight-line distance in km (haversine). */
create or replace function private.menu_km(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable set search_path = '' as $$
  select 2 * 6371.0088 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

/** Roads are not straight: the estimate is the straight line × 1.3, to 0.1 km. */
create or replace function private.menu_road_km(straight_km double precision)
returns numeric language sql immutable set search_path = '' as $$
  select round((straight_km * 1.3)::numeric, 1);
$$;

/** Base fee for the first base_km, then per_km for every extra km, rounded to 100 millimes. */
create or replace function private.menu_delivery_fee(road_km numeric, base_fee bigint, base_km numeric, per_km bigint)
returns bigint language sql immutable set search_path = '' as $$
  select (round((base_fee + per_km * greatest(0, road_km - base_km)) / 100.0) * 100)::bigint;
$$;

create or replace function private.menu_commission_rate()
returns numeric language sql immutable set search_path = '' as $$ select 0.100::numeric $$;

/** The restaurant's phone for the customer: the one set for online orders, else the business's, else its first location's. */
create or replace function private.menu_contact_phone(p_merchant uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select contact_phone from public.menu_settings where merchant_id = p_merchant),
    (select nullif(btrim(phone), '') from public.merchants where id = p_merchant),
    (select nullif(btrim(phone), '') from public.locations where merchant_id = p_merchant and is_active order by created_at limit 1));
$$;

/** True when this user is an active driver (or the owner / a role with the permission) of the business. */
create or replace function private.menu_is_driver(p_merchant uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.merchant_members m join public.roles r on r.id = m.role_id join public.merchants t on t.id = m.merchant_id
    where m.merchant_id = p_merchant and m.user_id = p_user and m.status = 'active' and t.status = 'active' and not m.is_support
      and ('*' = any (r.permissions) or 'deliveries.drive' = any (r.permissions)));
$$;

/** The "Livreur" role of a business (created the first time delivery is set up): it only sees the driver page. */
create or replace function private.menu_ensure_driver_role(p_merchant uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  select id into v from public.roles where merchant_id = p_merchant and key = 'driver';
  if v is null then
    insert into public.roles (merchant_id, key, name, description, permissions, is_system)
    values (p_merchant, 'driver', 'Livreur', 'Livre les commandes en ligne : voit seulement ses livraisons.', array['deliveries.drive'], true)
    on conflict (merchant_id, key) do nothing returning id into v;
    if v is null then select id into v from public.roles where merchant_id = p_merchant and key = 'driver'; end if;
  end if;
  return v;
end $$;

/**
 * Prices a list of items from the database (same rules as menu_place_order): {"ok":true,"lines":[...],"total":n}
 * or {"ok":false,"error":...}. Items: [{"key":"pizza","qty":1,"opts":["size:l"]}].
 */
create or replace function private.menu_price_items(p_merchant uuid, p_items jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d public.menu_dishes; it jsonb; g jsonb; c jsonb; picked jsonb; v_opts jsonb; v_sel text[];
  v_lines jsonb := '[]'::jsonb; v_total bigint := 0; v_unit bigint; q int; n int; v_min int; v_max int; v_qty int := 0;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    return jsonb_build_object('ok', false, 'error', 'invalid_items');
  end if;
  for it in select * from jsonb_array_elements(p_items) loop
    if jsonb_typeof(it) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_items'); end if;
    select * into d from public.menu_dishes where merchant_id = p_merchant and key = it ->> 'key' and available;
    if not found then return jsonb_build_object('ok', false, 'error', 'dish_unavailable', 'key', it ->> 'key'); end if;
    q := case when jsonb_typeof(it -> 'qty') = 'number' then greatest(1, least(20, floor((it ->> 'qty')::numeric)::int)) else 1 end;
    v_qty := v_qty + q;
    v_sel := case when jsonb_typeof(it -> 'opts') = 'array'
                  then array(select x from jsonb_array_elements_text(it -> 'opts') as x limit 40) else '{}'::text[] end;
    v_unit := d.price_millimes; v_opts := '[]'::jsonb;
    for g in select * from jsonb_array_elements(d.options) loop
      v_min := (g ->> 'min')::int; v_max := (g ->> 'max')::int;
      select coalesce(jsonb_agg(t.ch order by t.i), '[]'::jsonb) into picked
        from jsonb_array_elements(g -> 'choices') with ordinality as t(ch, i)
        where (g ->> 'id') || ':' || (t.ch ->> 'id') = any (v_sel);
      n := jsonb_array_length(picked);
      if n < v_min then
        select coalesce(jsonb_agg(x.ch order by x.i), '[]'::jsonb) into picked from (
          select t.ch, t.i from jsonb_array_elements(g -> 'choices') with ordinality as t(ch, i)
          order by coalesce((t.ch ->> 'default')::boolean, false) desc, t.i limit v_min) x;
        n := jsonb_array_length(picked);
      end if;
      if n > v_max then return jsonb_build_object('ok', false, 'error', 'too_many_choices', 'key', d.key, 'group', g ->> 'id'); end if;
      for c in select * from jsonb_array_elements(picked) loop
        v_unit := v_unit + (c ->> 'price')::bigint;
        v_opts := v_opts || jsonb_build_object('group', g -> 'title', 'name', c -> 'name', 'price', (c ->> 'price')::bigint);
      end loop;
    end loop;
    v_unit := greatest(0, v_unit);
    v_lines := v_lines || jsonb_build_object('dish_id', d.id, 'key', d.key, 'name', d.name, 'qty', q, 'price', v_unit, 'options', v_opts);
    v_total := v_total + v_unit * q;
  end loop;
  if v_qty > 100 then return jsonb_build_object('ok', false, 'error', 'invalid_items'); end if;
  return jsonb_build_object('ok', true, 'lines', v_lines, 'total', v_total);
end $$;

-- ───────── public menu: now tells the phone how online ordering works ─────────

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
      'enabled', s.online_enabled and v_entitled and (s.pickup_enabled or (s.delivery_enabled and s.store_lat is not null)),
      'pickup', s.pickup_enabled,
      'delivery', s.delivery_enabled and s.store_lat is not null,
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

-- ───────── guest functions (server only, after rate limiting) ─────────

/** Delivery fee for a pin: {"ok":true,"km":10.4,"straight_km":8,"fee":6700} or {"ok":false,"error":"out_of_zone"|...}. */
create or replace function public.menu_delivery_quote(p_slug text, p_lat double precision, p_lng double precision)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.merchants; s public.menu_settings; v_straight double precision; v_km numeric;
begin
  select * into m from public.merchants where slug = lower(btrim(coalesce(p_slug, ''))) and status = 'active';
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into s from public.menu_settings where merchant_id = m.id;
  if not found or not s.enabled or not s.online_enabled or not s.delivery_enabled or s.store_lat is null then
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

/**
 * An order from home: pickup, or delivery to a pin on the map. The phone is already normalized (E.164) by the server.
 * Returns {"ok":true,"id","number","token","food","fee","total","km"}.
 */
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
  if p_kind = 'delivery' and (not s.delivery_enabled or s.store_lat is null) then return jsonb_build_object('ok', false, 'error', 'delivery_closed'); end if;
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

/** What the customer sees on the tracking page (needs the unguessable token). The driver's position only while on the way. */
create or replace function public.menu_track(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.menu_orders; m public.merchants; s public.menu_settings; p public.menu_driver_positions;
begin
  if coalesce(p_token, '') !~ '^[a-f0-9]{32}$' then return null; end if;
  select * into o from public.menu_orders where tracking_token = p_token and created_at > now() - interval '3 days';
  if not found then return null; end if;
  select * into m from public.merchants where id = o.merchant_id;
  select * into s from public.menu_settings where merchant_id = o.merchant_id;
  if o.status = 'out_for_delivery' then
    select * into p from public.menu_driver_positions where order_id = o.id and updated_at > now() - interval '15 minutes';
  end if;
  return jsonb_build_object(
    'number', o.number, 'kind', o.kind, 'status', o.status, 'lang', o.lang, 'created_at', o.created_at,
    'accepted_at', o.accepted_at, 'ready_at', o.ready_at, 'out_at', o.out_at, 'closed_at', o.closed_at,
    'merchant', jsonb_build_object('name', coalesce(nullif(s.name ->> coalesce(o.lang, 'fr'), ''), nullif(s.name ->> 'fr', ''), m.name), 'slug', m.slug,
                                   'phone', private.menu_contact_phone(m.id), 'theme', s.theme),
    'store', case when s.store_lat is null then null else jsonb_build_object('lat', s.store_lat, 'lng', s.store_lng) end,
    'customer', jsonb_build_object('name', o.customer_name, 'address', o.address, 'lat', o.lat, 'lng', o.lng),
    'food', o.food_millimes, 'fee', o.delivery_fee_millimes, 'total', o.total_millimes, 'km', o.distance_km,
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty, 'price', i.unit_price_millimes, 'options', i.options) order by i.position)
                       from public.menu_order_items i where i.order_id = o.id), '[]'::jsonb),
    'driver', case when p.order_id is null then null else jsonb_build_object('lat', p.lat, 'lng', p.lng, 'at', p.updated_at) end,
    'reason', case when o.status = 'rejected' then o.reject_reason end
  );
end $$;

-- ───────── staff functions (dashboard) ─────────

/** Table orders only: the online ones move with menu_online_set_status. */
create or replace function public.menu_set_order_status(p_order_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.menu_orders; steps text[] := array['new', 'confirmed', 'preparing', 'served', 'paid'];
begin
  select * into o from public.menu_orders where id = p_order_id for update;
  if not found or not public.has_merchant_permission(o.merchant_id, 'cards.earn') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if o.kind <> 'table' then return jsonb_build_object('ok', false, 'error', 'wrong_kind'); end if;
  if p_status is null or not (p_status = any (steps) or p_status = 'cancelled') then return jsonb_build_object('ok', false, 'error', 'validation'); end if;
  if o.status = p_status then return jsonb_build_object('ok', true, 'status', o.status); end if;
  if o.status in ('paid', 'cancelled') then return jsonb_build_object('ok', false, 'error', 'closed'); end if;
  if p_status = 'cancelled' then
    if o.status = 'served' then return jsonb_build_object('ok', false, 'error', 'already_served'); end if;
  elsif array_position(steps, p_status) < array_position(steps, o.status) then
    return jsonb_build_object('ok', false, 'error', 'backwards');
  end if;
  update public.menu_orders set status = p_status, handled_by = auth.uid(),
    confirmed_at = case when p_status in ('confirmed', 'preparing', 'served', 'paid') then coalesce(confirmed_at, now()) else confirmed_at end,
    served_at = case when p_status in ('served', 'paid') then coalesce(served_at, now()) else served_at end,
    paid_at = case when p_status = 'paid' then now() else paid_at end,
    cancelled_at = case when p_status = 'cancelled' then now() else cancelled_at end
  where id = o.id;
  return jsonb_build_object('ok', true, 'status', p_status);
end $$;

create or replace function public.menu_pay_table(p_merchant_id uuid, p_table int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n int; v_total bigint;
begin
  if not public.has_merchant_permission(p_merchant_id, 'cards.earn') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  with paid as (
    update public.menu_orders set status = 'paid', paid_at = now(), handled_by = auth.uid(),
      confirmed_at = coalesce(confirmed_at, now()), served_at = coalesce(served_at, now())
    where merchant_id = p_merchant_id and kind = 'table' and table_no = p_table and status in ('new', 'confirmed', 'preparing', 'served')
    returning total_millimes
  ) select count(*), coalesce(sum(total_millimes), 0) into n, v_total from paid;
  update public.menu_calls set done = true, done_at = now(), done_by = auth.uid()
  where merchant_id = p_merchant_id and table_no = p_table and not done;
  return jsonb_build_object('ok', true, 'orders', n, 'total_millimes', v_total);
end $$;

/** Is this online move allowed? (mirror of canOnlineMoveTo in src/lib/menu/delivery.ts) */
create or replace function private.menu_online_can_move(p_kind text, p_from text, p_to text)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when p_from = p_to then true
    when p_from = 'new' then p_to in ('accepted', 'rejected')
    when p_from = 'accepted' then p_to in ('preparing', 'ready', 'cancelled') or (p_kind = 'delivery' and p_to = 'out_for_delivery')
    when p_from = 'preparing' then p_to in ('ready', 'cancelled') or (p_kind = 'delivery' and p_to = 'out_for_delivery')
    when p_from = 'ready' then p_to = 'cancelled' or (p_kind = 'pickup' and p_to = 'picked_up') or (p_kind = 'delivery' and p_to = 'out_for_delivery')
    when p_from = 'out_for_delivery' then p_kind = 'delivery' and p_to in ('delivered', 'failed')
    else false
  end;
$$;

/**
 * Closes or moves an online order and books the money (internal: callers check who may do it).
 * Completed (picked up / delivered): commission = rate × food. Failed: the food is lost, half for VAYRO, half for the
 * restaurant, and the restaurant owes the driver his food money back.
 */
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
    driver_refund_millimes = case when p_to = 'failed' then coalesce(driver_paid_millimes, food_millimes) else 0 end
  where id = o.id;
  if p_to in ('picked_up', 'delivered', 'failed', 'rejected', 'cancelled') then delete from public.menu_driver_positions where order_id = o.id; end if;
  return jsonb_build_object('ok', true, 'status', p_to);
end $$;

/** The restaurant moves an online order (accept, reject, kitchen, ready, picked up, out, delivered / failed on the driver's word). */
create or replace function public.menu_online_set_status(p_order_id uuid, p_status text, p_reason text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.menu_orders;
begin
  select * into o from public.menu_orders where id = p_order_id for update;
  if not found or not public.has_merchant_permission(o.merchant_id, 'cards.earn') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if o.kind = 'table' then return jsonb_build_object('ok', false, 'error', 'wrong_kind'); end if;
  return private.menu_online_apply(o, p_status, p_reason, p_note, auth.uid());
end $$;

/** The restaurant gives a delivery to one of its drivers (or takes it back with null) before it leaves. */
create or replace function public.menu_assign_driver(p_order_id uuid, p_driver uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.menu_orders;
begin
  select * into o from public.menu_orders where id = p_order_id for update;
  if not found or not public.has_merchant_permission(o.merchant_id, 'cards.earn') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if o.kind <> 'delivery' then return jsonb_build_object('ok', false, 'error', 'wrong_kind'); end if;
  if o.status not in ('new', 'accepted', 'preparing', 'ready') then return jsonb_build_object('ok', false, 'error', 'closed'); end if;
  if p_driver is not null and not private.menu_is_driver(o.merchant_id, p_driver) then return jsonb_build_object('ok', false, 'error', 'not_a_driver'); end if;
  update public.menu_orders set driver_id = p_driver, assigned_at = case when p_driver is null then null else now() end where id = o.id;
  return jsonb_build_object('ok', true);
end $$;

/** The restaurant gave the driver his food money back after a failed delivery. */
create or replace function public.menu_mark_driver_refunded(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.menu_orders;
begin
  select * into o from public.menu_orders where id = p_order_id for update;
  if not found or not public.has_merchant_permission(o.merchant_id, 'cards.earn') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if o.status <> 'failed' then return jsonb_build_object('ok', false, 'error', 'not_failed'); end if;
  update public.menu_orders set driver_refunded_at = coalesce(driver_refunded_at, now()) where id = o.id;
  return jsonb_build_object('ok', true);
end $$;

/** The drivers of a business (for the "assign" list on the board). */
create or replace function public.menu_drivers(p_merchant_id uuid)
returns table (user_id uuid, name text, email text, active_orders int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.has_merchant_permission(p_merchant_id, 'cards.earn') or public.has_merchant_permission(p_merchant_id, 'settings.manage')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select m.user_id, coalesce(nullif(p.full_name, ''), split_part(u.email::text, '@', 1)), u.email::text,
    (select count(*)::int from public.menu_orders o where o.driver_id = m.user_id and o.merchant_id = p_merchant_id
       and o.status in ('accepted', 'preparing', 'ready', 'out_for_delivery'))
  from public.merchant_members m join public.roles r on r.id = m.role_id join auth.users u on u.id = m.user_id
  left join public.profiles p on p.id = m.user_id
  where m.merchant_id = p_merchant_id and m.status = 'active' and not m.is_support and 'deliveries.drive' = any (r.permissions)
  order by 2;
end $$;

/** Turns online ordering on/off and sets delivery fees and the restaurant's pin (managers). Creates the "Livreur" role. */
create or replace function public.menu_save_online_settings(p_merchant_id uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_merchant_permission(p_merchant_id, 'settings.manage') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if not private.merchant_is_entitled(p_merchant_id) then return jsonb_build_object('ok', false, 'error', 'subscription_inactive'); end if;
  if jsonb_typeof(p) is distinct from 'object' then return jsonb_build_object('ok', false, 'error', 'validation'); end if;
  if coalesce((p ->> 'delivery_enabled')::boolean, false) and (p ->> 'store_lat') is null then
    return jsonb_build_object('ok', false, 'error', 'store_location_required');
  end if;
  begin
    update public.menu_settings set
      online_enabled = coalesce((p ->> 'online_enabled')::boolean, false),
      pickup_enabled = coalesce((p ->> 'pickup_enabled')::boolean, false),
      delivery_enabled = coalesce((p ->> 'delivery_enabled')::boolean, false),
      store_lat = (p ->> 'store_lat')::double precision, store_lng = (p ->> 'store_lng')::double precision,
      contact_phone = nullif(p ->> 'contact_phone', ''),
      delivery_base_fee_millimes = coalesce((p ->> 'base_fee')::bigint, 3000),
      delivery_base_km = coalesce((p ->> 'base_km')::numeric, 3),
      delivery_per_km_millimes = coalesce((p ->> 'per_km')::bigint, 500),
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

/** The "Livreur" role id (created if needed) so the merchant can invite a driver. */
create or replace function public.menu_driver_role(p_merchant_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_merchant_permission(p_merchant_id, 'employees.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  return private.menu_ensure_driver_role(p_merchant_id);
end $$;

-- ───────── driver functions (the driver's phone, logged in) ─────────

/** The driver's page: his deliveries, the ones nobody took yet, and what he closed today. */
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
        'total', o.total_millimes, 'fail_reason', o.fail_reason, 'closed_at', o.closed_at, 'driver_refund', o.driver_refund_millimes,
        'refunded', o.driver_refunded_at is not null,
        'items', (select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'qty', i.qty, 'options', i.options) order by i.position), '[]'::jsonb)
                  from public.menu_order_items i where i.order_id = o.id)) order by o.created_at)
      from public.menu_orders o
      where o.merchant_id = p_merchant_id and o.kind = 'delivery' and (
        (o.driver_id = uid and o.status in ('accepted', 'preparing', 'ready', 'out_for_delivery'))
        or (o.driver_id is null and o.status in ('accepted', 'preparing', 'ready'))
        or (o.driver_id = uid and o.status in ('delivered', 'failed') and o.closed_at > now() - interval '18 hours'))), '[]'::jsonb));
end $$;

/** The driver takes a delivery nobody has yet. */
create or replace function public.menu_driver_claim(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.menu_orders; uid uuid := auth.uid();
begin
  select * into o from public.menu_orders where id = p_order_id for update;
  if not found or uid is null or not private.menu_is_driver(o.merchant_id, uid) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if o.kind <> 'delivery' or o.status not in ('accepted', 'preparing', 'ready') then return jsonb_build_object('ok', false, 'error', 'closed'); end if;
  if o.driver_id is not null and o.driver_id <> uid then return jsonb_build_object('ok', false, 'error', 'taken'); end if;
  update public.menu_orders set driver_id = uid, assigned_at = coalesce(assigned_at, now()) where id = o.id;
  return jsonb_build_object('ok', true);
end $$;

/** The driver's steps on his own delivery: out_for_delivery (paid the restaurant, left), delivered, failed (+ reason). */
create or replace function public.menu_driver_set_status(p_order_id uuid, p_status text, p_reason text default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.menu_orders; uid uuid := auth.uid();
begin
  select * into o from public.menu_orders where id = p_order_id for update;
  if not found or uid is null or o.driver_id is distinct from uid or not private.menu_is_driver(o.merchant_id, uid) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  if p_status not in ('out_for_delivery', 'delivered', 'failed') then return jsonb_build_object('ok', false, 'error', 'validation'); end if;
  return private.menu_online_apply(o, p_status, p_reason, p_note, uid);
end $$;

/** The driver's phone shares where he is, only while his delivery is on the way (at most every 4 s). */
create or replace function public.menu_driver_position(p_order_id uuid, p_lat double precision, p_lng double precision, p_accuracy int default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.menu_orders; uid uuid := auth.uid(); v_last timestamptz;
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;
  select * into o from public.menu_orders where id = p_order_id;
  if not found or uid is null or o.driver_id is distinct from uid then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if o.status <> 'out_for_delivery' then return jsonb_build_object('ok', false, 'error', 'not_active'); end if;
  select updated_at into v_last from public.menu_driver_positions where order_id = o.id;
  if v_last is not null and v_last > now() - interval '4 seconds' then return jsonb_build_object('ok', true, 'skipped', true); end if;
  insert into public.menu_driver_positions (order_id, merchant_id, driver_id, lat, lng, accuracy_m, updated_at)
  values (o.id, o.merchant_id, uid, p_lat, p_lng, least(greatest(coalesce(p_accuracy, 0), 0), 100000), now())
  on conflict (order_id) do update set lat = excluded.lat, lng = excluded.lng, accuracy_m = excluded.accuracy_m, updated_at = now(), driver_id = excluded.driver_id;
  return jsonb_build_object('ok', true);
end $$;

-- ───────── statements: VAYRO's commission and its share of failed deliveries ─────────

/** One month (Africa/Tunis) of a business's online orders: what it owes VAYRO. */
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
        'customer_name', o.customer_name, 'food', o.food_millimes, 'fee', o.delivery_fee_millimes, 'commission', o.commission_millimes,
        'vayro_loss', o.vayro_loss_millimes, 'fail_reason', o.fail_reason, 'driver_refund', o.driver_refund_millimes,
        'refunded', o.driver_refunded_at is not null) order by o.closed_at desc)
      from public.menu_orders o
      where o.merchant_id = p_merchant_id and o.kind <> 'table' and o.status in ('picked_up', 'delivered', 'failed')
        and o.closed_at >= (date_trunc('month', coalesce(p_month, current_date))::timestamp at time zone 'Africa/Tunis')
        and o.closed_at < ((date_trunc('month', coalesce(p_month, current_date)) + interval '1 month')::timestamp at time zone 'Africa/Tunis')), '[]'::jsonb));
end $$;

/** Platform admin: every business's statement for a month (those with online activity). */
create or replace function public.admin_menu_statements(p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(private.menu_statement(x.merchant_id, coalesce(p_month, current_date))
                                    || jsonb_build_object('merchant_id', x.merchant_id, 'name', x.name) order by x.name)
    from (select distinct o.merchant_id, m.name from public.menu_orders o join public.merchants m on m.id = o.merchant_id
          where o.kind <> 'table' and o.status in ('picked_up', 'delivered', 'failed')
            and o.closed_at >= (date_trunc('month', coalesce(p_month, current_date))::timestamp at time zone 'Africa/Tunis')
            and o.closed_at < ((date_trunc('month', coalesce(p_month, current_date)) + interval '1 month')::timestamp at time zone 'Africa/Tunis')) x), '[]'::jsonb);
end $$;

-- ───────── grants ─────────

revoke all on function private.menu_km(double precision, double precision, double precision, double precision), private.menu_road_km(double precision),
  private.menu_delivery_fee(numeric, bigint, numeric, bigint), private.menu_commission_rate(), private.menu_contact_phone(uuid),
  private.menu_is_driver(uuid, uuid), private.menu_ensure_driver_role(uuid), private.menu_price_items(uuid, jsonb),
  private.menu_online_can_move(text, text, text), private.menu_online_apply(public.menu_orders, text, text, text, uuid),
  private.menu_statement(uuid, date) from public, anon, authenticated;

revoke all on function public.menu_delivery_quote(text, double precision, double precision),
  public.menu_place_online_order(text, text, jsonb, text, text, double precision, double precision, text, text, text, text),
  public.menu_track(text), public.menu_online_set_status(uuid, text, text, text), public.menu_assign_driver(uuid, uuid),
  public.menu_mark_driver_refunded(uuid), public.menu_drivers(uuid), public.menu_save_online_settings(uuid, jsonb), public.menu_driver_role(uuid),
  public.menu_driver_board(uuid), public.menu_driver_claim(uuid), public.menu_driver_set_status(uuid, text, text, text),
  public.menu_driver_position(uuid, double precision, double precision, int), public.menu_online_statement(uuid, date),
  public.admin_menu_statements(date) from public, anon;
revoke all on function public.menu_delivery_quote(text, double precision, double precision),
  public.menu_place_online_order(text, text, jsonb, text, text, double precision, double precision, text, text, text, text),
  public.menu_track(text) from authenticated;
grant execute on function public.menu_delivery_quote(text, double precision, double precision),
  public.menu_place_online_order(text, text, jsonb, text, text, double precision, double precision, text, text, text, text),
  public.menu_track(text) to service_role;
grant execute on function public.menu_online_set_status(uuid, text, text, text), public.menu_assign_driver(uuid, uuid),
  public.menu_mark_driver_refunded(uuid), public.menu_drivers(uuid), public.menu_save_online_settings(uuid, jsonb), public.menu_driver_role(uuid),
  public.menu_driver_board(uuid), public.menu_driver_claim(uuid), public.menu_driver_set_status(uuid, text, text, text),
  public.menu_driver_position(uuid, double precision, double precision, int), public.menu_online_statement(uuid, date),
  public.admin_menu_statements(date) to authenticated, service_role;

-- live board: the dashboard map follows the drivers (Realtime applies the RLS above)
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'menu_driver_positions') then
    alter publication supabase_realtime add table public.menu_driver_positions;
  end if;
end $$;
