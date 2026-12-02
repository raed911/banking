-- VAYRO · 0039 · White-label partners.
-- A partner resells VAYRO under its own name, logo, colours and domain. Its merchants live on the same platform.
-- Money: a credit line (e.g. 10 000 TND). Each activation uses the FULL sale price from the credit; VAYRO's share is a fixed
-- % of the reference price (never of the sale price). Unsettled activations are grouped in statements payable within 10 days;
-- once paid, the credit is free again. Late payment → graduated restrictions (10 d no activations, 20 d console, 30 d merchants).

create table public.partners (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  domain text unique check (domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  status text not null default 'active' check (status in ('active', 'suspended')),
  suspended_manually boolean not null default false,
  logo_path text check (length(logo_path) <= 300),
  primary_color text not null default '#101828' check (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  accent_color text not null default '#C6F36B' check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  support_email text check (length(support_email) <= 120),
  support_phone text check (length(support_phone) <= 30),
  email_from text check (length(email_from) <= 120),               -- sender on the partner's own verified domain
  credit_limit_millimes bigint not null default 10000000 check (credit_limit_millimes >= 0),
  share_percent numeric(5, 2) not null default 50 check (share_percent between 0 and 100),
  trial_days int not null default 7 check (trial_days between 0 and 60),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger partners_touch before update on public.partners for each row execute function private.touch_updated_at();

create table public.partner_plans (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id) on delete cascade,
  label text not null check (length(label) between 1 and 40),
  months int not null check (months between 1 and 36),
  reference_millimes bigint not null check (reference_millimes > 0),
  active boolean not null default true,
  unique (partner_id, months)
);

create table public.partner_members (
  partner_id uuid not null references public.partners (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'staff')),
  created_at timestamptz not null default now(),
  primary key (partner_id, user_id)
);

alter table public.merchants
  add column partner_id uuid references public.partners (id) on delete set null,
  add column suspended_by_partner boolean not null default false;
create index merchants_partner_idx on public.merchants (partner_id) where partner_id is not null;

create table public.partner_settlements (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id) on delete cascade,
  number text not null unique,
  sales_millimes bigint not null default 0,
  due_millimes bigint not null default 0,         -- VAYRO's share to pay
  activations int not null default 0,
  status text not null default 'open' check (status in ('open', 'paid')),
  issued_at timestamptz not null default now(),
  due_at timestamptz not null,
  paid_at timestamptz,
  payment_reference text,
  reason text not null default 'monthly' check (reason in ('monthly', 'credit_used', 'manual'))
);
create index partner_settlements_partner_idx on public.partner_settlements (partner_id, issued_at desc);
create sequence public.partner_settlement_seq;

create table public.partner_activations (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id) on delete cascade,
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  plan_id uuid references public.partner_plans (id) on delete set null,
  months int not null,
  sale_millimes bigint not null check (sale_millimes > 0),
  reference_millimes bigint not null,
  share_millimes bigint not null,                 -- fixed VAYRO share (share_percent of the reference price)
  status text not null default 'active' check (status in ('active', 'pending_approval', 'rejected', 'canceled')),
  period_start timestamptz,
  period_end timestamptz,
  settlement_id uuid references public.partner_settlements (id) on delete set null,
  note text check (length(note) <= 300),
  created_by uuid references auth.users (id) on delete set null,
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index partner_activations_partner_idx on public.partner_activations (partner_id, created_at desc);
create index partner_activations_unsettled on public.partner_activations (partner_id) where status = 'active' and settlement_id is null;

-- ───────── access ─────────
create or replace function private.is_partner_member(p_partner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.partner_members where partner_id = p_partner and user_id = auth.uid());
$$;
grant execute on function private.is_partner_member(uuid) to authenticated;

alter table public.partners enable row level security; alter table public.partners force row level security;
alter table public.partner_plans enable row level security; alter table public.partner_plans force row level security;
alter table public.partner_members enable row level security; alter table public.partner_members force row level security;
alter table public.partner_settlements enable row level security; alter table public.partner_settlements force row level security;
alter table public.partner_activations enable row level security; alter table public.partner_activations force row level security;
grant all on public.partners, public.partner_plans, public.partner_members, public.partner_settlements, public.partner_activations to service_role;
grant select on public.partners, public.partner_plans, public.partner_members, public.partner_settlements, public.partner_activations to authenticated;
grant update (logo_path, primary_color, accent_color, support_email, support_phone) on public.partners to authenticated;
create policy "partner reads itself" on public.partners for select to authenticated using ((select private.is_partner_member(id)) or (select public.is_platform_admin()));
create policy "partner edits its branding" on public.partners for update to authenticated using ((select private.is_partner_member(id)) and status = 'active');
create policy "partner reads plans" on public.partner_plans for select to authenticated using ((select private.is_partner_member(partner_id)) or (select public.is_platform_admin()));
create policy "partner reads members" on public.partner_members for select to authenticated using ((select private.is_partner_member(partner_id)) or (select public.is_platform_admin()));
create policy "partner reads statements" on public.partner_settlements for select to authenticated using ((select private.is_partner_member(partner_id)) or (select public.is_platform_admin()));
create policy "partner reads activations" on public.partner_activations for select to authenticated using ((select private.is_partner_member(partner_id)) or (select public.is_platform_admin()));

-- the partner sees its merchants (name, status, subscription) — not their customers
create or replace function public.partner_merchants(p_partner_id uuid)
returns table (merchant_id uuid, name text, slug text, status public.merchant_status, city text, created_at timestamptz, sub_status public.subscription_status, trial_ends_at timestamptz, period_end timestamptz, owner_email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_partner_member(p_partner_id) or public.is_platform_admin()) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select m.id, m.name, m.slug, m.status, m.city, m.created_at, s.status, s.trial_ends_at, s.current_period_end,
    (select u.email::text from public.merchant_members mm join public.roles r on r.id = mm.role_id join auth.users u on u.id = mm.user_id
      where mm.merchant_id = m.id and r.key = 'owner' and not mm.is_support order by mm.created_at limit 1)
  from public.merchants m left join public.subscriptions s on s.merchant_id = m.id
  where m.partner_id = p_partner_id order by m.created_at desc;
end $$;

/** Credit used = sales not yet paid for (unsettled + open statements). */
create or replace function private.partner_credit(p_partner_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'limit', p.credit_limit_millimes,
    'used', coalesce((select sum(a.sale_millimes) from public.partner_activations a left join public.partner_settlements s on s.id = a.settlement_id
                      where a.partner_id = p.id and a.status = 'active' and (a.settlement_id is null or s.status = 'open')), 0),
    'unsettled_sales', coalesce((select sum(sale_millimes) from public.partner_activations where partner_id = p.id and status = 'active' and settlement_id is null), 0),
    'unsettled_share', coalesce((select sum(share_millimes) from public.partner_activations where partner_id = p.id and status = 'active' and settlement_id is null), 0),
    'open_due', coalesce((select sum(due_millimes) from public.partner_settlements where partner_id = p.id and status = 'open'), 0),
    'overdue_days', coalesce((select max(extract(day from now() - due_at))::int from public.partner_settlements where partner_id = p.id and status = 'open' and due_at < now()), 0),
    'pending_approvals', (select count(*) from public.partner_activations where partner_id = p.id and status = 'pending_approval'))
  from public.partners p where p.id = p_partner_id;
$$;
create or replace function public.partner_overview(p_partner_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_partner_member(p_partner_id) or public.is_platform_admin()) then raise exception 'forbidden' using errcode = '42501'; end if;
  return private.partner_credit(p_partner_id) || jsonb_build_object(
    'merchants', (select count(*) from public.merchants where partner_id = p_partner_id),
    'active_merchants', (select count(*) from public.merchants m join public.subscriptions s on s.merchant_id = m.id where m.partner_id = p_partner_id and private.merchant_is_entitled(m.id)));
end $$;

/** Extends the merchant's subscription by the activation's months (from today, or from the current end if still running). */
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
    values (a.merchant_id, plan_id, 'active', 1, start_at, start_at + make_interval(months => a.months), 'partner', 'Activation partenaire');
  else
    update public.subscriptions set status = 'active', current_period_start = start_at, current_period_end = start_at + make_interval(months => a.months), provider = 'partner'
    where id = s.id;
  end if;
  update public.partner_activations set period_start = start_at, period_end = start_at + make_interval(months => a.months) where id = a.id;
end $$;

/** Groups the unsettled activations into a statement (payable within 10 days). */
create or replace function private.close_partner_statement(p_partner_id uuid, p_reason text default 'monthly')
returns uuid language plpgsql security definer set search_path = '' as $$
declare sid uuid; n int; sales bigint; due bigint;
begin
  select count(*), coalesce(sum(sale_millimes), 0), coalesce(sum(share_millimes), 0) into n, sales, due
  from public.partner_activations where partner_id = p_partner_id and status = 'active' and settlement_id is null;
  if n = 0 then return null; end if;
  insert into public.partner_settlements (partner_id, number, sales_millimes, due_millimes, activations, due_at, reason)
  values (p_partner_id, 'PRT-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.partner_settlement_seq')::text, 5, '0'), sales, due, n, now() + interval '10 days', p_reason)
  returning id into sid;
  update public.partner_activations set settlement_id = sid where partner_id = p_partner_id and status = 'active' and settlement_id is null;
  return sid;
end $$;

/**
 * Partner activates or renews one of its merchants with a fixed plan. The sale price is free above the reference price;
 * below it, the activation waits for VAYRO's approval. VAYRO's share never changes.
 */
create or replace function public.partner_activate(p_merchant_id uuid, p_plan_id uuid, p_sale_millimes bigint default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.merchants; p public.partners; pl public.partner_plans; sale bigint; credit jsonb; aid uuid; pending boolean;
begin
  select * into m from public.merchants where id = p_merchant_id;
  if not found or m.partner_id is null or not private.is_partner_member(m.partner_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select * into p from public.partners where id = m.partner_id for update;
  if p.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'partner_suspended'); end if;
  select * into pl from public.partner_plans where id = p_plan_id and partner_id = p.id and active;
  if not found then return jsonb_build_object('ok', false, 'error', 'plan_not_found'); end if;
  sale := coalesce(p_sale_millimes, pl.reference_millimes);
  if sale <= 0 or sale > 100000000 then return jsonb_build_object('ok', false, 'error', 'invalid_price'); end if;
  credit := private.partner_credit(p.id);
  if (credit ->> 'overdue_days')::int >= 10 then return jsonb_build_object('ok', false, 'error', 'payment_overdue'); end if;
  if (credit ->> 'used')::bigint + sale > p.credit_limit_millimes then return jsonb_build_object('ok', false, 'error', 'credit_exhausted', 'available', p.credit_limit_millimes - (credit ->> 'used')::bigint); end if;
  pending := sale < pl.reference_millimes;
  insert into public.partner_activations (partner_id, merchant_id, plan_id, months, sale_millimes, reference_millimes, share_millimes, status, note, created_by)
  values (p.id, m.id, pl.id, pl.months, sale, pl.reference_millimes, round(pl.reference_millimes * p.share_percent / 100), case when pending then 'pending_approval' else 'active' end, nullif(trim(coalesce(p_note, '')), ''), auth.uid())
  returning id into aid;
  if pending then
    perform private.audit(m.id, 'partner.price_requested', 'partner_activation', aid::text, jsonb_build_object('sale', sale, 'reference', pl.reference_millimes), 'user');
    return jsonb_build_object('ok', true, 'pending', true, 'id', aid);
  end if;
  perform private.apply_partner_activation(aid);
  perform private.audit(m.id, 'partner.activated', 'partner_activation', aid::text, jsonb_build_object('sale', sale, 'months', pl.months, 'by', 'partner'), 'user');
  -- credit fully used → statement now
  if (private.partner_credit(p.id) ->> 'used')::bigint >= p.credit_limit_millimes then perform private.close_partner_statement(p.id, 'credit_used'); end if;
  return jsonb_build_object('ok', true, 'pending', false, 'id', aid);
end $$;

/** VAYRO approves or rejects a below-reference price. */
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
    if (credit ->> 'used')::bigint + a.sale_millimes > lim then return jsonb_build_object('ok', false, 'error', 'credit_exhausted'); end if;
  end if;
  update public.partner_activations set status = case when p_approve then 'active' else 'rejected' end, decided_by = auth.uid(), decided_at = now() where id = a.id;
  if p_approve then perform private.apply_partner_activation(a.id); end if;
  perform private.audit(a.merchant_id, case when p_approve then 'partner.price_approved' else 'partner.price_rejected' end, 'partner_activation', a.id::text, jsonb_build_object('sale', a.sale_millimes), 'admin');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_close_partner_statement(p_partner_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  sid := private.close_partner_statement(p_partner_id, 'manual');
  return jsonb_build_object('ok', sid is not null, 'id', sid, 'error', case when sid is null then 'nothing_to_bill' end);
end $$;

/** Payment received: the statement is paid, credit is free again, restrictions are lifted when nothing is late. */
create or replace function public.admin_mark_partner_paid(p_settlement_id uuid, p_reference text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare st public.partner_settlements;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into st from public.partner_settlements where id = p_settlement_id for update;
  if not found or st.status = 'paid' then return jsonb_build_object('ok', false, 'error', 'not_open'); end if;
  update public.partner_settlements set status = 'paid', paid_at = now(), payment_reference = nullif(trim(coalesce(p_reference, '')), '') where id = st.id;
  perform private.partner_enforce(st.partner_id);
  perform private.audit(null, 'partner.statement_paid', 'partner_settlement', st.id::text, jsonb_build_object('due', st.due_millimes, 'partner', st.partner_id), 'admin');
  return jsonb_build_object('ok', true);
end $$;

/** Applies the graduated restrictions for one partner from its oldest late statement. */
create or replace function private.partner_enforce(p_partner_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare late int;
begin
  late := (private.partner_credit(p_partner_id) ->> 'overdue_days')::int;
  if late >= 20 then update public.partners set status = 'suspended' where id = p_partner_id and status = 'active';
  else update public.partners set status = 'active' where id = p_partner_id and status = 'suspended' and not suspended_manually;
  end if;
  if late >= 30 then
    update public.merchants set status = 'suspended', suspended_by_partner = true where partner_id = p_partner_id and status = 'active';
  else
    update public.merchants set status = 'active', suspended_by_partner = false where partner_id = p_partner_id and suspended_by_partner;
  end if;
  return late;
end $$;

/** Daily: monthly statements on the 1st, then restrictions for late partners. */
create or replace function private.run_partner_billing()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p record; closed int := 0;
begin
  if extract(day from now() at time zone 'Africa/Tunis') = 1 then
    for p in select id from public.partners loop
      if private.close_partner_statement(p.id, 'monthly') is not null then closed := closed + 1; end if;
    end loop;
  end if;
  for p in select id from public.partners loop perform private.partner_enforce(p.id); end loop;
  return jsonb_build_object('closed', closed);
end $$;
do $$ begin perform cron.schedule('vayro-partner-billing', '35 5 * * *', 'select private.run_partner_billing()');
exception when others then raise notice 'pg_cron not available: %', sqlerrm; end $$;

/** Admin creates a partner with the standard price list (99 / 499 / 999 TND). */
create or replace function public.admin_create_partner(p_name text, p_slug text, p_domain text default null, p_credit_millimes bigint default 10000000, p_share numeric default 50, p_trial_days int default 7)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.partners (name, slug, domain, credit_limit_millimes, share_percent, trial_days)
  values (trim(p_name), lower(trim(p_slug)), nullif(lower(trim(coalesce(p_domain, ''))), ''), p_credit_millimes, p_share, p_trial_days) returning id into pid;
  insert into public.partner_plans (partner_id, label, months, reference_millimes) values
    (pid, '1 mois', 1, 99000), (pid, '6 mois', 6, 499000), (pid, '12 mois', 12, 999000);
  perform private.audit(null, 'partner.created', 'partner', pid::text, jsonb_build_object('name', p_name), 'admin');
  return pid;
end $$;

/** Admin suspends / reactivates a partner by hand (independent from late payments). */
create or replace function public.admin_set_partner_status(p_partner_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.partners set suspended_manually = not p_active, status = case when p_active then 'active' else 'suspended' end where id = p_partner_id;
  if p_active then perform private.partner_enforce(p_partner_id); end if;
  perform private.audit(null, case when p_active then 'partner.reactivated' else 'partner.suspended' end, 'partner', p_partner_id::text, '{}'::jsonb, 'admin');
end $$;

revoke all on function public.admin_set_partner_status(uuid, boolean) from public, anon;
grant execute on function public.admin_set_partner_status(uuid, boolean) to authenticated;

revoke all on function public.partner_merchants(uuid), public.partner_overview(uuid), public.partner_activate(uuid, uuid, bigint, text),
  public.admin_decide_partner_price(uuid, boolean), public.admin_close_partner_statement(uuid), public.admin_mark_partner_paid(uuid, text),
  public.admin_create_partner(text, text, text, bigint, numeric, int) from public, anon;
grant execute on function public.partner_merchants(uuid), public.partner_overview(uuid), public.partner_activate(uuid, uuid, bigint, text),
  public.admin_decide_partner_price(uuid, boolean), public.admin_close_partner_statement(uuid), public.admin_mark_partner_paid(uuid, text),
  public.admin_create_partner(text, text, text, bigint, numeric, int) to authenticated;
