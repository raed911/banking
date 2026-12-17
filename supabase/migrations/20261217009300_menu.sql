-- VAYRO · 0093 · Menu: the table menu with 3D / AR, orders from the table, waiter calls and bills.
-- Free for every business (ported from the former standalone "Vayro Menu" product, now one system with VAYRO).
--
-- Flow: the guest scans the table QR (/m/<merchant slug>?t=<table>) → order 'new' → the waiter confirms it at the table
--       ('confirmed') → kitchen ('preparing') → 'served' → the table pays ('paid').
-- Guests never touch these tables: the server (service role) calls the menu_* guest functions below after rate limiting,
-- and every price is computed here from the database, never trusted from the phone.
-- Money is in millimes (1 TND = 1000), like the rest of VAYRO. No loyalty coupling (no automatic stamps on orders).

-- ───────── helpers ─────────

/** A {"fr","ar","en"} text object: only those keys, only strings, each at most max_len characters. */
create or replace function private.menu_i18n_ok(j jsonb, max_len int)
returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(j) = 'object' and not exists (
    select 1 from jsonb_each(j) e
    where e.key not in ('fr', 'ar', 'en') or jsonb_typeof(e.value) <> 'string' or char_length(e.value #>> '{}') > max_len
  );
$$;

/**
 * Sizes, extras, doneness… the way food-delivery apps do it. A dish's options are a list of groups:
 * [{"id":"size","title":{"fr":"Taille",...},"min":1,"max":1,"choices":[{"id":"m","name":{...},"price":0,"default":true}, ...]}]
 * min 1 + max 1 = exactly one (round); min 0 + max N = optional, up to N (square). A choice's price (millimes) is added to the dish.
 */
create or replace function private.menu_options_ok(o jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare g jsonb; c jsonb; gids text[] := '{}'; cids text[]; v_min int; v_max int;
begin
  if jsonb_typeof(o) is distinct from 'array' or jsonb_array_length(o) > 10 then return false; end if;
  for g in select * from jsonb_array_elements(o) loop
    if jsonb_typeof(g) <> 'object' or coalesce(g ->> 'id', '') !~ '^[a-z0-9_-]{1,24}$' or (g ->> 'id') = any (gids) then return false; end if;
    gids := gids || (g ->> 'id');
    if not private.menu_i18n_ok(coalesce(g -> 'title', 'null'::jsonb), 60) then return false; end if;
    if jsonb_typeof(g -> 'min') <> 'number' or jsonb_typeof(g -> 'max') <> 'number' then return false; end if;
    v_min := (g ->> 'min')::numeric; v_max := (g ->> 'max')::numeric;
    if v_min < 0 or v_max < 1 or v_min > v_max or v_max > 20 then return false; end if;
    if jsonb_typeof(g -> 'choices') <> 'array' or jsonb_array_length(g -> 'choices') not between 1 and 20
       or jsonb_array_length(g -> 'choices') < v_min then return false; end if;
    cids := '{}';
    for c in select * from jsonb_array_elements(g -> 'choices') loop
      if jsonb_typeof(c) <> 'object' or coalesce(c ->> 'id', '') !~ '^[a-z0-9_-]{1,24}$' or (c ->> 'id') = any (cids) then return false; end if;
      cids := cids || (c ->> 'id');
      if not private.menu_i18n_ok(coalesce(c -> 'name', 'null'::jsonb), 60) then return false; end if;
      if jsonb_typeof(c -> 'price') <> 'number' or (c ->> 'price')::numeric <> trunc((c ->> 'price')::numeric)
         or (c ->> 'price')::numeric not between -100000000 and 100000000 then return false; end if;
      if c ? 'default' and jsonb_typeof(c -> 'default') <> 'boolean' then return false; end if;
    end loop;
  end loop;
  return true;
exception when others then return false;
end $$;

-- ───────── tables ─────────

-- One row per business that set up its menu. The public link uses the business slug.
create table public.menu_settings (
  merchant_id uuid primary key references public.merchants (id) on delete cascade,
  enabled boolean not null default true,                 -- the public menu is online
  ordering_enabled boolean not null default true,        -- guests can order, call the waiter and ask for the bill from the table
  name jsonb not null default '{}'::jsonb check (private.menu_i18n_ok(name, 60)),       -- empty = the business name
  tagline jsonb not null default '{}'::jsonb check (private.menu_i18n_ok(tagline, 120)),
  theme text not null default 'noir' check (theme in ('noir', 'trattoria', 'omakase', 'blanc')),
  currency text not null default 'TND' check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger menu_settings_touch before update on public.menu_settings for each row execute function private.touch_updated_at();

create table public.menu_tables (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  number int not null check (number between 1 and 999),
  label text check (char_length(label) <= 40),            -- "Terrasse 3" (optional)
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (merchant_id, number)
);

create table public.menu_dishes (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  category text not null check (category in ('starters', 'mains', 'desserts', 'drinks')),
  name jsonb not null check (private.menu_i18n_ok(name, 80) and name <> '{}'::jsonb),
  description jsonb not null default '{}'::jsonb check (private.menu_i18n_ok(description, 400)),
  price_millimes bigint not null check (price_millimes between 0 and 100000000),
  kcal int check (kcal between 0 and 10000),
  spicy smallint not null default 0 check (spicy between 0 and 2),
  prep_minutes int not null default 10 check (prep_minutes between 0 and 240),
  allergens text[] not null default '{}' check (allergens <@ array['gluten', 'egg', 'fish', 'sesame', 'nuts', 'milk', 'shellfish', 'soy', 'peanuts']),
  popular boolean not null default false,                  -- "chef's signature": shown in the 3D showroom on top
  model_url text check (model_url ~ '^https://' and char_length(model_url) <= 500),           -- .glb (Android / web)
  ios_model_url text check (ios_model_url ~ '^https://' and char_length(ios_model_url) <= 500), -- .usdz (iPhone AR Quick Look)
  image_url text check (image_url ~ '^https://' and char_length(image_url) <= 500),
  options jsonb not null default '[]'::jsonb check (private.menu_options_ok(options)),
  available boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (merchant_id, key)
);
create trigger menu_dishes_touch before update on public.menu_dishes for each row execute function private.touch_updated_at();
create index menu_dishes_merchant_idx on public.menu_dishes (merchant_id, sort);

create table public.menu_orders (
  id uuid primary key default gen_random_uuid(),         -- unguessable: the guest follows the order with it
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  number int not null,                                    -- short number shown to the guest and the staff (101, 102…, per day)
  table_no int not null,
  notes text check (char_length(notes) <= 300),
  total_millimes bigint not null check (total_millimes >= 0),
  status text not null default 'new' check (status in ('new', 'confirmed', 'preparing', 'served', 'paid', 'cancelled')),
  lang text check (lang in ('fr', 'ar', 'en')),
  confirmed_at timestamptz,
  served_at timestamptz,
  paid_at timestamptz,
  cancelled_at timestamptz,
  handled_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger menu_orders_touch before update on public.menu_orders for each row execute function private.touch_updated_at();
create index menu_orders_open_idx on public.menu_orders (merchant_id, status, created_at desc);
create index menu_orders_table_idx on public.menu_orders (merchant_id, table_no, created_at desc);

-- What was ordered, as it was priced at that moment (the dish may change or disappear later).
create table public.menu_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.menu_orders (id) on delete cascade,
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  dish_id uuid references public.menu_dishes (id) on delete set null,
  dish_key text not null,
  name jsonb not null,
  qty int not null check (qty between 1 and 20),
  unit_price_millimes bigint not null check (unit_price_millimes >= 0),
  options jsonb not null default '[]'::jsonb,             -- [{"group":{...title},"name":{...},"price":3000}]
  position int not null default 0
);
create index menu_order_items_order_idx on public.menu_order_items (order_id, position);
create index menu_order_items_merchant_idx on public.menu_order_items (merchant_id);

-- "Call the waiter" and "the bill, please" from the table.
create table public.menu_calls (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  table_no int not null,
  kind text not null check (kind in ('waiter', 'bill')),
  done boolean not null default false,
  done_at timestamptz,
  done_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
-- repeated taps never pile up: one open call per table and kind
create unique index menu_calls_open_uq on public.menu_calls (merchant_id, table_no, kind) where not done;
create index menu_calls_merchant_idx on public.menu_calls (merchant_id, created_at desc);

-- ───────── row level security ─────────
alter table public.menu_settings enable row level security; alter table public.menu_settings force row level security;
alter table public.menu_tables enable row level security; alter table public.menu_tables force row level security;
alter table public.menu_dishes enable row level security; alter table public.menu_dishes force row level security;
alter table public.menu_orders enable row level security; alter table public.menu_orders force row level security;
alter table public.menu_order_items enable row level security; alter table public.menu_order_items force row level security;
alter table public.menu_calls enable row level security; alter table public.menu_calls force row level security;

grant all on public.menu_settings, public.menu_tables, public.menu_dishes, public.menu_orders, public.menu_order_items, public.menu_calls to service_role;
grant select, insert, update, delete on public.menu_settings, public.menu_tables, public.menu_dishes to authenticated;
grant select on public.menu_orders, public.menu_order_items, public.menu_calls to authenticated;

-- The team sees the menu; the people who manage the business's settings change it.
create policy "members read menu settings" on public.menu_settings for select to authenticated
  using ((select public.is_merchant_member(merchant_id)) or (select public.is_platform_admin()));
create policy "managers write menu settings" on public.menu_settings for all to authenticated
  using ((select public.has_merchant_permission(merchant_id, 'settings.manage')))
  with check ((select public.has_merchant_permission(merchant_id, 'settings.manage')));

create policy "members read menu tables" on public.menu_tables for select to authenticated
  using ((select public.is_merchant_member(merchant_id)) or (select public.is_platform_admin()));
create policy "managers write menu tables" on public.menu_tables for all to authenticated
  using ((select public.has_merchant_permission(merchant_id, 'settings.manage')))
  with check ((select public.has_merchant_permission(merchant_id, 'settings.manage')));

create policy "members read menu dishes" on public.menu_dishes for select to authenticated
  using ((select public.is_merchant_member(merchant_id)) or (select public.is_platform_admin()));
create policy "managers write menu dishes" on public.menu_dishes for all to authenticated
  using ((select public.has_merchant_permission(merchant_id, 'settings.manage')))
  with check ((select public.has_merchant_permission(merchant_id, 'settings.manage')));

-- Orders, items and calls: the counter staff (and managers) read them; every change goes through the functions below.
create policy "staff read menu orders" on public.menu_orders for select to authenticated
  using ((select public.has_merchant_permission(merchant_id, 'cards.earn')) or (select public.has_merchant_permission(merchant_id, 'settings.manage')) or (select public.is_platform_admin()));
create policy "staff read menu order items" on public.menu_order_items for select to authenticated
  using ((select public.has_merchant_permission(merchant_id, 'cards.earn')) or (select public.has_merchant_permission(merchant_id, 'settings.manage')) or (select public.is_platform_admin()));
create policy "staff read menu calls" on public.menu_calls for select to authenticated
  using ((select public.has_merchant_permission(merchant_id, 'cards.earn')) or (select public.has_merchant_permission(merchant_id, 'settings.manage')) or (select public.is_platform_admin()));

-- ───────── staff functions (dashboard) ─────────

/** Moves an order along: new → confirmed (waiter at the table) → preparing → served → paid, or cancelled before it is served. */
create or replace function public.menu_set_order_status(p_order_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.menu_orders; steps text[] := array['new', 'confirmed', 'preparing', 'served', 'paid'];
begin
  select * into o from public.menu_orders where id = p_order_id for update;
  if not found or not public.has_merchant_permission(o.merchant_id, 'cards.earn') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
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

/** A waiter call or bill request is handled. */
create or replace function public.menu_close_call(p_call_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.menu_calls;
begin
  select * into c from public.menu_calls where id = p_call_id for update;
  if not found or not public.has_merchant_permission(c.merchant_id, 'cards.earn') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if not c.done then update public.menu_calls set done = true, done_at = now(), done_by = auth.uid() where id = c.id; end if;
  return jsonb_build_object('ok', true);
end $$;

/** The table pays: every open order of that table is paid and its bill request is closed. */
create or replace function public.menu_pay_table(p_merchant_id uuid, p_table int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n int; v_total bigint;
begin
  if not public.has_merchant_permission(p_merchant_id, 'cards.earn') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  with paid as (
    update public.menu_orders set status = 'paid', paid_at = now(), handled_by = auth.uid(),
      confirmed_at = coalesce(confirmed_at, now()), served_at = coalesce(served_at, now())
    where merchant_id = p_merchant_id and table_no = p_table and status in ('new', 'confirmed', 'preparing', 'served')
    returning total_millimes
  ) select count(*), coalesce(sum(total_millimes), 0) into n, v_total from paid;
  update public.menu_calls set done = true, done_at = now(), done_by = auth.uid()
  where merchant_id = p_merchant_id and table_no = p_table and not done;
  return jsonb_build_object('ok', true, 'orders', n, 'total_millimes', v_total);
end $$;

-- ───────── guest functions (server only, after rate limiting) ─────────

/** The public menu of a business, or null when it is not online. */
create or replace function public.menu_public(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.merchants; s public.menu_settings;
begin
  select * into m from public.merchants where slug = lower(btrim(coalesce(p_slug, ''))) and status = 'active';
  if not found then return null; end if;
  select * into s from public.menu_settings where merchant_id = m.id;
  if not found or not s.enabled then return null; end if;
  return jsonb_build_object(
    'merchant', jsonb_build_object('id', m.id, 'slug', m.slug, 'name', m.name, 'logo_path', m.logo_path, 'brand_color', m.brand_color),
    'settings', jsonb_build_object('name', s.name, 'tagline', s.tagline, 'theme', s.theme, 'currency', s.currency,
                                   'ordering', s.ordering_enabled and private.merchant_is_entitled(m.id)),
    'tables', coalesce((select jsonb_agg(t.number order by t.number) from public.menu_tables t where t.merchant_id = m.id and t.active), '[]'::jsonb),
    'dishes', coalesce((select jsonb_agg(jsonb_build_object(
        'key', d.key, 'category', d.category, 'name', d.name, 'description', d.description, 'price', d.price_millimes,
        'kcal', d.kcal, 'spicy', d.spicy, 'prep_minutes', d.prep_minutes, 'allergens', to_jsonb(d.allergens), 'popular', d.popular,
        'model_url', d.model_url, 'ios_model_url', d.ios_model_url, 'image_url', d.image_url, 'options', d.options) order by d.sort, d.created_at)
      from public.menu_dishes d where d.merchant_id = m.id and d.available), '[]'::jsonb)
  );
end $$;

/**
 * Places an order from a table. Items: [{"key":"pizza","qty":1,"opts":["size:l","extras:burrata"]}].
 * Dish and option prices come from the database. A required group left short gets its default choice(s);
 * more choices than a group allows is refused.
 */
create or replace function public.menu_place_order(p_slug text, p_table int, p_items jsonb, p_notes text default null, p_lang text default 'fr')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m public.merchants; s public.menu_settings; d public.menu_dishes; it jsonb; g jsonb; c jsonb; picked jsonb; v_opts jsonb; v_sel text[];
  v_lines jsonb := '[]'::jsonb; v_total bigint := 0; v_unit bigint; q int; n int; v_min int; v_max int; v_no int; v_id uuid; v_qty int := 0; i int := 0;
begin
  select * into m from public.merchants where slug = lower(btrim(coalesce(p_slug, ''))) and status = 'active';
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into s from public.menu_settings where merchant_id = m.id;
  if not found or not s.enabled then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not s.ordering_enabled or not private.merchant_is_entitled(m.id) then return jsonb_build_object('ok', false, 'error', 'ordering_closed'); end if;
  if p_table is null or not exists (select 1 from public.menu_tables where merchant_id = m.id and number = p_table and active) then
    return jsonb_build_object('ok', false, 'error', 'invalid_table');
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    return jsonb_build_object('ok', false, 'error', 'invalid_items');
  end if;
  if char_length(coalesce(p_notes, '')) > 300 then return jsonb_build_object('ok', false, 'error', 'validation'); end if;
  -- abuse guard: a table does not send more than 8 orders in 10 minutes, a business gets at most 300 orders an hour
  if (select count(*) from public.menu_orders where merchant_id = m.id and table_no = p_table and created_at > now() - interval '10 minutes') >= 8
     or (select count(*) from public.menu_orders where merchant_id = m.id and created_at > now() - interval '1 hour') >= 300 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;

  for it in select * from jsonb_array_elements(p_items) loop
    if jsonb_typeof(it) <> 'object' then return jsonb_build_object('ok', false, 'error', 'invalid_items'); end if;
    select * into d from public.menu_dishes where merchant_id = m.id and key = it ->> 'key' and available;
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
        -- a required group left short: the restaurant's default (then the first choices)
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

  -- short order numbers per business and day, without two orders getting the same one
  perform pg_advisory_xact_lock(hashtextextended('menu_order:' || m.id::text, 0));
  select coalesce(max(number), 100) + 1 into v_no from public.menu_orders where merchant_id = m.id and created_at > now() - interval '1 day';
  insert into public.menu_orders (merchant_id, number, table_no, notes, total_millimes, lang)
  values (m.id, v_no, p_table, nullif(btrim(coalesce(p_notes, '')), ''), v_total, case when p_lang in ('fr', 'ar', 'en') then p_lang else 'fr' end)
  returning id into v_id;
  for it in select * from jsonb_array_elements(v_lines) loop
    insert into public.menu_order_items (order_id, merchant_id, dish_id, dish_key, name, qty, unit_price_millimes, options, position)
    values (v_id, m.id, (it ->> 'dish_id')::uuid, it ->> 'key', it -> 'name', (it ->> 'qty')::int, (it ->> 'price')::bigint, it -> 'options', i);
    i := i + 1;
  end loop;
  return jsonb_build_object('ok', true, 'id', v_id, 'number', v_no, 'total_millimes', v_total);
end $$;

/** The guest follows their own order (needs the unguessable order id). */
create or replace function public.menu_order_status(p_order_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('status', status, 'number', number, 'table_no', table_no, 'total_millimes', total_millimes)
  from public.menu_orders where id = p_order_id and created_at > now() - interval '2 days';
$$;

/** Call the waiter or ask for the bill. Repeated taps keep one open call per table and kind. */
create or replace function public.menu_call_staff(p_slug text, p_table int, p_kind text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.merchants; s public.menu_settings;
begin
  if p_kind not in ('waiter', 'bill') then return jsonb_build_object('ok', false, 'error', 'validation'); end if;
  select * into m from public.merchants where slug = lower(btrim(coalesce(p_slug, ''))) and status = 'active';
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into s from public.menu_settings where merchant_id = m.id;
  if not found or not s.enabled then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not s.ordering_enabled or not private.merchant_is_entitled(m.id) then return jsonb_build_object('ok', false, 'error', 'ordering_closed'); end if;
  if p_table is null or not exists (select 1 from public.menu_tables where merchant_id = m.id and number = p_table and active) then
    return jsonb_build_object('ok', false, 'error', 'invalid_table');
  end if;
  if (select count(*) from public.menu_calls where merchant_id = m.id and table_no = p_table and created_at > now() - interval '10 minutes') >= 10 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;
  insert into public.menu_calls (merchant_id, table_no, kind) values (m.id, p_table, p_kind)
  on conflict (merchant_id, table_no, kind) where not done do nothing;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.menu_set_order_status(uuid, text), public.menu_close_call(uuid), public.menu_pay_table(uuid, int),
  public.menu_public(text), public.menu_place_order(text, int, jsonb, text, text), public.menu_order_status(uuid),
  public.menu_call_staff(text, int, text) from public, anon;
grant execute on function public.menu_set_order_status(uuid, text), public.menu_close_call(uuid), public.menu_pay_table(uuid, int) to authenticated;
revoke all on function public.menu_public(text), public.menu_place_order(text, int, jsonb, text, text), public.menu_order_status(uuid),
  public.menu_call_staff(text, int, text) from authenticated;
grant execute on function public.menu_public(text), public.menu_place_order(text, int, jsonb, text, text), public.menu_order_status(uuid),
  public.menu_call_staff(text, int, text) to service_role;
-- the checks on the tables below run as the writing role
grant usage on schema private to service_role;
grant execute on function private.menu_i18n_ok(jsonb, int), private.menu_options_ok(jsonb) to authenticated, service_role;

-- ───────── live board: orders and calls are pushed to the staff (Realtime applies the RLS above) ─────────
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'menu_orders') then
    alter publication supabase_realtime add table public.menu_orders;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'menu_calls') then
    alter publication supabase_realtime add table public.menu_calls;
  end if;
end $$;

-- ───────── storage: dish photos and 3D models (public), namespaced by merchant id ─────────
-- library/ holds VAYRO's ready-made 3D dishes (uploaded by the platform); <merchant id>/ is each business's own files.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('menu-assets', 'menu-assets', true, 15728640,
        array['image/png', 'image/jpeg', 'image/webp', 'model/gltf-binary', 'model/vnd.usdz+zip'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.can_write_menu_asset(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.merchants m
    where m.id::text = (storage.foldername(object_name))[1] and public.has_merchant_permission(m.id, 'settings.manage')
  );
$$;
grant execute on function private.can_write_menu_asset(text) to authenticated;

create policy "menu assets insert" on storage.objects for insert to authenticated with check (bucket_id = 'menu-assets' and private.can_write_menu_asset(name));
create policy "menu assets update" on storage.objects for update to authenticated using (bucket_id = 'menu-assets' and private.can_write_menu_asset(name));
create policy "menu assets delete" on storage.objects for delete to authenticated using (bucket_id = 'menu-assets' and private.can_write_menu_asset(name));
