-- VAYRO · 0030 · Finance phase 3 (owner only): products & stock, sales (separate from loyalty), purchases,
-- equipment inventory, and optional customer invoices with sequential numbers.

alter table public.finance_entries drop constraint finance_entries_source_check;
alter table public.finance_entries add constraint finance_entries_source_check check (source in ('manual', 'loyalty', 'appointment', 'recurring', 'sale', 'purchase'));

-- per-merchant sequential numbers (sales V-2026-0001, invoices F-2026-0001)
create table private.merchant_counters (merchant_id uuid not null references public.merchants (id) on delete cascade, key text not null, year int not null, value int not null default 0, primary key (merchant_id, key, year));
create or replace function private.next_number(p_merchant uuid, p_key text, p_prefix text)
returns text language plpgsql security definer set search_path = '' as $$
declare y int := extract(year from now())::int; v int;
begin
  insert into private.merchant_counters (merchant_id, key, year, value) values (p_merchant, p_key, y, 1)
  on conflict (merchant_id, key, year) do update set value = private.merchant_counters.value + 1 returning value into v;
  return p_prefix || '-' || y || '-' || lpad(v::text, 4, '0');
end $$;

create table public.products (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  reference text check (length(reference) <= 60),
  buy_price_millimes bigint not null default 0 check (buy_price_millimes >= 0),
  sell_price_millimes bigint not null default 0 check (sell_price_millimes >= 0),
  stock_qty int not null default 0,
  low_stock_threshold int not null default 3 check (low_stock_threshold >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger products_touch before update on public.products for each row execute function private.touch_updated_at();
create index products_merchant_idx on public.products (merchant_id, active);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  number text not null,
  sold_on date not null,
  customer_id uuid references public.customers (id) on delete set null,
  customer_name text check (length(customer_name) <= 120),
  total_millimes bigint not null check (total_millimes >= 0),
  method text not null default 'cash' check (method in ('cash', 'card', 'cheque', 'transfer', 'other')),
  note text check (length(note) <= 300),
  status text not null default 'completed' check (status in ('completed', 'canceled')),
  invoice_number text,
  invoiced_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (merchant_id, number)
);
create index sales_merchant_idx on public.sales (merchant_id, sold_on desc);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  name text not null,
  qty int not null check (qty > 0 and qty <= 10000),
  unit_price_millimes bigint not null check (unit_price_millimes >= 0),
  unit_cost_millimes bigint not null default 0
);
create index sale_items_sale_idx on public.sale_items (sale_id);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  kind text not null check (kind in ('purchase', 'sale', 'adjust', 'cancel')),
  qty int not null,
  unit_price_millimes bigint,
  sale_id uuid references public.sales (id) on delete set null,
  note text check (length(note) <= 200),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index stock_movements_product_idx on public.stock_movements (product_id, created_at desc);

create table public.equipment (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  purchase_price_millimes bigint not null default 0 check (purchase_price_millimes >= 0),
  purchased_on date,
  supplier text check (length(supplier) <= 120),
  serial_number text check (length(serial_number) <= 80),
  warranty_until date,
  status text not null default 'in_use' check (status in ('in_use', 'repair', 'retired')),
  notes text check (length(notes) <= 500),
  expense_entry_id uuid references public.finance_entries (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger equipment_touch before update on public.equipment for each row execute function private.touch_updated_at();

-- ───────── RLS: owner only; stock and sales change only through the functions below ─────────
alter table public.products enable row level security;        alter table public.products force row level security;
alter table public.sales enable row level security;           alter table public.sales force row level security;
alter table public.sale_items enable row level security;      alter table public.sale_items force row level security;
alter table public.stock_movements enable row level security; alter table public.stock_movements force row level security;
alter table public.equipment enable row level security;       alter table public.equipment force row level security;
grant all on public.products, public.sales, public.sale_items, public.stock_movements, public.equipment to service_role;
grant select on public.products, public.sales, public.sale_items, public.stock_movements, public.equipment to authenticated;
grant insert (merchant_id, name, reference, buy_price_millimes, sell_price_millimes, low_stock_threshold, active) on public.products to authenticated;
grant update (name, reference, buy_price_millimes, sell_price_millimes, low_stock_threshold, active) on public.products to authenticated;
grant insert (merchant_id, name, purchase_price_millimes, purchased_on, supplier, serial_number, warranty_until, status, notes, expense_entry_id) on public.equipment to authenticated;
grant update (name, purchase_price_millimes, purchased_on, supplier, serial_number, warranty_until, status, notes, expense_entry_id) on public.equipment to authenticated;
grant delete on public.equipment to authenticated;
create policy "owner products" on public.products for select to authenticated using ((select private.is_merchant_owner(merchant_id)));
create policy "owner add products" on public.products for insert to authenticated with check ((select private.is_merchant_owner(merchant_id)));
create policy "owner edit products" on public.products for update to authenticated using ((select private.is_merchant_owner(merchant_id)));
create policy "owner sales" on public.sales for select to authenticated using ((select private.is_merchant_owner(merchant_id)));
create policy "owner sale items" on public.sale_items for select to authenticated using (exists (select 1 from public.sales s where s.id = sale_id and private.is_merchant_owner(s.merchant_id)));
create policy "owner stock moves" on public.stock_movements for select to authenticated using ((select private.is_merchant_owner(merchant_id)));
create policy "owner equipment" on public.equipment for select to authenticated using ((select private.is_merchant_owner(merchant_id)));
create policy "owner add equipment" on public.equipment for insert to authenticated with check ((select private.is_merchant_owner(merchant_id))
  and (expense_entry_id is null or exists (select 1 from public.finance_entries e where e.id = expense_entry_id and e.merchant_id = equipment.merchant_id)));
create policy "owner edit equipment" on public.equipment for update to authenticated using ((select private.is_merchant_owner(merchant_id)));
create policy "owner delete equipment" on public.equipment for delete to authenticated using ((select private.is_merchant_owner(merchant_id)));

-- ───────── sales ─────────
/** Records a sale: items [{product_id, qty, unit_price_millimes?}], decrements stock, books the income ("products"). */
create or replace function public.record_sale(p_merchant_id uuid, p_items jsonb, p_method text default 'cash', p_customer_id uuid default null,
  p_customer_name text default null, p_note text default null, p_sold_on date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare it jsonb; p public.products; q int; price bigint; total bigint := 0; sale_id uuid; num text; tz text; d date; low text[] := '{}';
begin
  if not private.is_merchant_owner(p_merchant_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then return jsonb_build_object('ok', false, 'error', 'empty'); end if;
  if p_customer_id is not null and not exists (select 1 from public.customers where id = p_customer_id and merchant_id = p_merchant_id) then return jsonb_build_object('ok', false, 'error', 'customer_not_found'); end if;
  select timezone into tz from public.merchants where id = p_merchant_id;
  d := coalesce(p_sold_on, (now() at time zone coalesce(tz, 'Africa/Tunis'))::date);
  for it in select * from jsonb_array_elements(p_items) loop
    q := (it ->> 'qty')::int;
    if q is null or q < 1 or q > 10000 then return jsonb_build_object('ok', false, 'error', 'invalid_qty'); end if;
  end loop;
  -- lock products in a stable order and check stock against the total quantity per product
  for it in select jsonb_build_object('product_id', value ->> 'product_id', 'qty', sum((value ->> 'qty')::int)) from jsonb_array_elements(p_items) group by value ->> 'product_id' order by value ->> 'product_id' loop
    select * into p from public.products where id = (it ->> 'product_id')::uuid and merchant_id = p_merchant_id for update;
    if not found then return jsonb_build_object('ok', false, 'error', 'product_not_found'); end if;
    if p.stock_qty < (it ->> 'qty')::int then return jsonb_build_object('ok', false, 'error', 'insufficient_stock', 'product', p.name, 'stock', p.stock_qty); end if;
  end loop;
  num := private.next_number(p_merchant_id, 'sale', 'V');
  insert into public.sales (merchant_id, number, sold_on, customer_id, customer_name, total_millimes, method, note, created_by)
  values (p_merchant_id, num, d, p_customer_id, nullif(left(trim(p_customer_name), 120), ''), 0,
    case when p_method in ('cash', 'card', 'cheque', 'transfer', 'other') then p_method else 'cash' end, nullif(left(trim(p_note), 300), ''), auth.uid())
  returning id into sale_id;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into p from public.products where id = (it ->> 'product_id')::uuid;
    q := (it ->> 'qty')::int;
    price := coalesce((it ->> 'unit_price_millimes')::bigint, p.sell_price_millimes);
    if price < 0 then raise exception 'invalid_price'; end if;
    insert into public.sale_items (sale_id, product_id, name, qty, unit_price_millimes, unit_cost_millimes) values (sale_id, p.id, p.name, q, price, p.buy_price_millimes);
    update public.products set stock_qty = stock_qty - q where id = p.id;
    insert into public.stock_movements (merchant_id, product_id, kind, qty, unit_price_millimes, sale_id, created_by) values (p_merchant_id, p.id, 'sale', -q, price, sale_id, auth.uid());
    total := total + price * q;
    if p.stock_qty - q <= p.low_stock_threshold then low := low || p.name; end if;
  end loop;
  update public.sales set total_millimes = total where id = sale_id;
  if total > 0 then
    insert into public.finance_entries (merchant_id, kind, category, amount_millimes, occurred_on, label, method, source, source_id, customer_id, created_by)
    values (p_merchant_id, 'income', 'products', total, d, 'Vente ' || num, case when p_method in ('cash', 'card', 'cheque', 'transfer', 'other') then p_method else 'cash' end, 'sale', sale_id, p_customer_id, auth.uid());
  end if;
  if cardinality(low) > 0 then
    insert into public.notifications (merchant_id, type, title, body, link)
    values (p_merchant_id, 'stock.low', 'Stock bas', array_to_string(low, ', '), '/dashboard/finance/sales?view=products');
  end if;
  return jsonb_build_object('ok', true, 'sale_id', sale_id, 'number', num, 'total', total, 'low_stock', to_jsonb(low));
end $$;

create or replace function public.cancel_sale(p_sale_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.sales; i record;
begin
  select * into s from public.sales where id = p_sale_id for update;
  if not found or not private.is_merchant_owner(s.merchant_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if s.status = 'canceled' then return jsonb_build_object('ok', false, 'error', 'already_canceled'); end if;
  for i in select * from public.sale_items where sale_id = s.id and product_id is not null loop
    update public.products set stock_qty = stock_qty + i.qty where id = i.product_id;
    insert into public.stock_movements (merchant_id, product_id, kind, qty, sale_id, note, created_by) values (s.merchant_id, i.product_id, 'cancel', i.qty, s.id, 'Annulation ' || s.number, auth.uid());
  end loop;
  update public.sales set status = 'canceled' where id = s.id;
  delete from public.finance_entries where source = 'sale' and source_id = s.id;
  return jsonb_build_object('ok', true);
end $$;

/** Restock from a supplier: +qty, updates the buy price, books the expense ("suppliers"), paid or to pay. */
create or replace function public.record_purchase(p_product_id uuid, p_qty int, p_unit_cost_millimes bigint, p_supplier text default null,
  p_paid boolean default true, p_due_on date default null, p_method text default 'cash', p_on date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.products; tz text; d date; total bigint;
begin
  select * into p from public.products where id = p_product_id for update;
  if not found or not private.is_merchant_owner(p.merchant_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_qty is null or p_qty < 1 or p_qty > 100000 or p_unit_cost_millimes is null or p_unit_cost_millimes < 0 then return jsonb_build_object('ok', false, 'error', 'invalid_qty'); end if;
  select timezone into tz from public.merchants where id = p.merchant_id;
  d := coalesce(p_on, (now() at time zone coalesce(tz, 'Africa/Tunis'))::date);
  total := p_qty * p_unit_cost_millimes;
  update public.products set stock_qty = stock_qty + p_qty, buy_price_millimes = case when p_unit_cost_millimes > 0 then p_unit_cost_millimes else buy_price_millimes end where id = p.id;
  insert into public.stock_movements (merchant_id, product_id, kind, qty, unit_price_millimes, note, created_by) values (p.merchant_id, p.id, 'purchase', p_qty, p_unit_cost_millimes, nullif(left(trim(p_supplier), 200), ''), auth.uid());
  if total > 0 then
    insert into public.finance_entries (merchant_id, kind, category, amount_millimes, occurred_on, label, method, status, due_on, paid_on, source, created_by)
    values (p.merchant_id, 'expense', 'suppliers', total, d, left('Achat ' || p_qty || ' × ' || p.name || coalesce(' · ' || nullif(trim(p_supplier), ''), ''), 120),
      case when p_method in ('cash', 'card', 'cheque', 'transfer', 'other') then p_method else 'cash' end,
      case when p_paid then 'paid' else 'unpaid' end, case when p_paid then null else p_due_on end, case when p_paid then d end, 'purchase', auth.uid());
  end if;
  return jsonb_build_object('ok', true, 'stock', p.stock_qty + p_qty);
end $$;

create or replace function public.adjust_stock(p_product_id uuid, p_new_qty int, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.products;
begin
  select * into p from public.products where id = p_product_id for update;
  if not found or not private.is_merchant_owner(p.merchant_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if p_new_qty is null or p_new_qty < 0 or p_new_qty > 1000000 then return jsonb_build_object('ok', false, 'error', 'invalid_qty'); end if;
  if p_new_qty <> p.stock_qty then
    update public.products set stock_qty = p_new_qty where id = p.id;
    insert into public.stock_movements (merchant_id, product_id, kind, qty, note, created_by) values (p.merchant_id, p.id, 'adjust', p_new_qty - p.stock_qty, nullif(left(trim(p_note), 200), ''), auth.uid());
  end if;
  return jsonb_build_object('ok', true);
end $$;

/** Gives a sale its invoice number (once) — the printable invoice is rendered by the app. */
create or replace function public.invoice_sale(p_sale_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.sales;
begin
  select * into s from public.sales where id = p_sale_id for update;
  if not found or not private.is_merchant_owner(s.merchant_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if s.status = 'canceled' then return jsonb_build_object('ok', false, 'error', 'canceled'); end if;
  if s.invoice_number is null then
    update public.sales set invoice_number = private.next_number(s.merchant_id, 'invoice', 'F'), invoiced_at = now() where id = s.id returning * into s;
  end if;
  return jsonb_build_object('ok', true, 'invoice_number', s.invoice_number);
end $$;

revoke all on function public.record_sale(uuid, jsonb, text, uuid, text, text, date), public.cancel_sale(uuid), public.record_purchase(uuid, int, bigint, text, boolean, date, text, date),
  public.adjust_stock(uuid, int, text), public.invoice_sale(uuid) from public, anon;
grant execute on function public.record_sale(uuid, jsonb, text, uuid, text, text, date), public.cancel_sale(uuid), public.record_purchase(uuid, int, bigint, text, boolean, date, text, date),
  public.adjust_stock(uuid, int, text), public.invoice_sale(uuid) to authenticated;
