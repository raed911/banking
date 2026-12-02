-- VAYRO · 0032 · Wallet coupons: a coupon given to one customer becomes its own pass (Apple "coupon" / Google "offer").
-- Staff issue it at the scanner; the customer adds it to their Wallet; scanning it in store redeems it once and voids the pass.

create table public.issued_coupons (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  coupon_id uuid not null references public.coupons (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  card_id uuid references public.loyalty_cards (id) on delete set null,
  serial text not null unique default ('C' || private.random_code(9)),
  public_token text not null unique default private.random_token(24),
  status text not null default 'active' check (status in ('active', 'used', 'expired', 'cancelled')),
  expires_at timestamptz,
  reminded_at timestamptz,
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null,
  redemption_id uuid references public.coupon_redemptions (id) on delete set null,
  issued_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger issued_coupons_touch before update on public.issued_coupons for each row execute function private.touch_updated_at();
create index issued_coupons_customer_idx on public.issued_coupons (customer_id, status);
create index issued_coupons_merchant_idx on public.issued_coupons (merchant_id, created_at desc);
create index issued_coupons_expiry_idx on public.issued_coupons (expires_at) where status = 'active';

alter table public.issued_coupons enable row level security; alter table public.issued_coupons force row level security;
grant all on public.issued_coupons to service_role;
grant select on public.issued_coupons to authenticated;
create policy "members read issued coupons" on public.issued_coupons for select to authenticated using ((select public.is_merchant_member(merchant_id)));

-- a Wallet pass now belongs to a loyalty card OR to an issued coupon
alter table public.wallet_passes alter column card_id drop not null;
alter table public.wallet_passes add column issued_coupon_id uuid references public.issued_coupons (id) on delete cascade;
alter table public.wallet_passes add constraint wallet_pass_owner_ck check (num_nonnulls(card_id, issued_coupon_id) = 1);
create index wallet_passes_coupon_idx on public.wallet_passes (issued_coupon_id) where issued_coupon_id is not null;

/** Gives one customer a personal, single-use copy of an active coupon (valid p_valid_days, never past the coupon's own end). */
create or replace function public.issue_coupon(p_coupon_id uuid, p_card_id uuid, p_valid_days int default 30)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.coupons; card public.loyalty_cards; ic public.issued_coupons; exp timestamptz;
begin
  select * into c from public.coupons where id = p_coupon_id;
  if not found or not public.has_merchant_permission(c.merchant_id, 'coupons.redeem') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if not private.merchant_is_entitled(c.merchant_id) then return jsonb_build_object('ok', false, 'error', 'subscription_inactive'); end if;
  if c.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'coupon_inactive'); end if;
  if c.ends_at is not null and now() > c.ends_at then return jsonb_build_object('ok', false, 'error', 'coupon_expired'); end if;
  if c.max_redemptions is not null and c.redemptions_count >= c.max_redemptions then return jsonb_build_object('ok', false, 'error', 'coupon_exhausted'); end if;
  select * into card from public.loyalty_cards where id = p_card_id and merchant_id = c.merchant_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'card_not_found'); end if;
  if p_valid_days is null or p_valid_days < 1 or p_valid_days > 365 then return jsonb_build_object('ok', false, 'error', 'invalid_validity'); end if;
  exp := now() + make_interval(days => p_valid_days);
  if c.ends_at is not null and c.ends_at < exp then exp := c.ends_at; end if;
  insert into public.issued_coupons (merchant_id, coupon_id, customer_id, card_id, expires_at, issued_by)
  values (c.merchant_id, c.id, card.customer_id, card.id, exp, auth.uid()) returning * into ic;
  -- the loyalty pass lists the new coupon on its back (and notifies)
  perform private.enqueue_job('wallet.update', jsonb_build_object('card_id', card.id), 'card:' || card.id::text, interval '2 seconds');
  return jsonb_build_object('ok', true, 'id', ic.id, 'serial', ic.serial, 'token', ic.public_token, 'expires_at', ic.expires_at);
end $$;

/** Redeems a personal coupon scanned from the customer's Wallet (QR "VYC.<serial>"). Single use; voids the pass. */
create or replace function public.redeem_issued_coupon(p_merchant_id uuid, p_serial text, p_idempotency_key text, p_location_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ic public.issued_coupons; c public.coupons; red uuid; prev jsonb;
begin
  if not public.has_merchant_permission(p_merchant_id, 'coupons.redeem') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if not private.merchant_is_entitled(p_merchant_id) then return jsonb_build_object('ok', false, 'error', 'subscription_inactive'); end if;
  select * into ic from public.issued_coupons where merchant_id = p_merchant_id and serial = upper(trim(p_serial)) for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'coupon_not_found'); end if;
  select * into c from public.coupons where id = ic.coupon_id;
  if exists (select 1 from public.coupon_redemptions where merchant_id = p_merchant_id and idempotency_key = p_idempotency_key) then
    return jsonb_build_object('ok', true, 'duplicate', true, 'coupon', c.name, 'kind', c.kind, 'value', c.value);
  end if;
  if ic.status = 'used' then
    perform private.flag(p_merchant_id, ic.card_id, ic.customer_id, 'coupon_reuse', 'medium', jsonb_build_object('coupon', c.code, 'serial', ic.serial));
    return jsonb_build_object('ok', false, 'error', 'coupon_already_used', 'used_at', ic.used_at);
  end if;
  if ic.status <> 'active' then return jsonb_build_object('ok', false, 'error', case when ic.status = 'expired' then 'coupon_expired' else 'coupon_inactive' end); end if;
  if ic.expires_at is not null and now() > ic.expires_at then
    update public.issued_coupons set status = 'expired' where id = ic.id;
    perform private.enqueue_job('coupon.wallet', jsonb_build_object('issued_coupon_id', ic.id), 'coupon:' || ic.id::text);
    return jsonb_build_object('ok', false, 'error', 'coupon_expired');
  end if;
  if c.status not in ('active', 'paused') then return jsonb_build_object('ok', false, 'error', 'coupon_inactive'); end if;
  insert into public.coupon_redemptions (merchant_id, coupon_id, customer_id, card_id, location_id, redeemed_by, idempotency_key)
  values (p_merchant_id, c.id, ic.customer_id, ic.card_id, p_location_id, auth.uid(), p_idempotency_key) returning id into red;
  update public.coupons set redemptions_count = redemptions_count + 1 where id = c.id;
  update public.issued_coupons set status = 'used', used_at = now(), used_by = auth.uid(), redemption_id = red where id = ic.id;
  perform private.enqueue_job('coupon.wallet', jsonb_build_object('issued_coupon_id', ic.id), 'coupon:' || ic.id::text);
  if ic.card_id is not null then perform private.enqueue_job('wallet.update', jsonb_build_object('card_id', ic.card_id), 'card:' || ic.card_id::text, interval '2 seconds'); end if;
  return jsonb_build_object('ok', true, 'coupon', c.name, 'kind', c.kind, 'value', c.value, 'customer_id', ic.customer_id, 'card_id', ic.card_id);
end $$;

/** Staff can withdraw a personal coupon that was given by mistake. */
create or replace function public.cancel_issued_coupon(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare ic public.issued_coupons;
begin
  select * into ic from public.issued_coupons where id = p_id for update;
  if not found or not public.has_merchant_permission(ic.merchant_id, 'coupons.manage') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if ic.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'not_active'); end if;
  update public.issued_coupons set status = 'cancelled' where id = ic.id;
  perform private.enqueue_job('coupon.wallet', jsonb_build_object('issued_coupon_id', ic.id), 'coupon:' || ic.id::text);
  if ic.card_id is not null then perform private.enqueue_job('wallet.update', jsonb_build_object('card_id', ic.card_id), 'card:' || ic.card_id::text, interval '2 seconds'); end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.issue_coupon(uuid, uuid, int), public.redeem_issued_coupon(uuid, text, text, uuid), public.cancel_issued_coupon(uuid) from public, anon;
grant execute on function public.issue_coupon(uuid, uuid, int), public.redeem_issued_coupon(uuid, text, text, uuid), public.cancel_issued_coupon(uuid) to authenticated;

/** Hourly: the day before expiry the pass changes its validity line (→ lock-screen notification); past expiry the coupon expires. */
create or replace function private.run_coupon_expiry()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; reminded int := 0; expired int := 0;
begin
  for r in update public.issued_coupons set reminded_at = now()
    where status = 'active' and reminded_at is null and expires_at is not null and expires_at > now() and expires_at <= now() + interval '24 hours'
      and created_at < now() - interval '24 hours'
    returning id
  loop
    perform private.enqueue_job('coupon.wallet', jsonb_build_object('issued_coupon_id', r.id, 'remind', 'true'), 'coupon:' || r.id::text);
    reminded := reminded + 1;
  end loop;
  for r in update public.issued_coupons set status = 'expired' where status = 'active' and expires_at is not null and expires_at <= now() returning id, card_id
  loop
    perform private.enqueue_job('coupon.wallet', jsonb_build_object('issued_coupon_id', r.id), 'coupon:' || r.id::text);
    if r.card_id is not null then perform private.enqueue_job('wallet.update', jsonb_build_object('card_id', r.card_id), 'card:' || r.card_id::text, interval '2 seconds'); end if;
    expired := expired + 1;
  end loop;
  return jsonb_build_object('reminded', reminded, 'expired', expired);
end $$;
do $$ begin perform cron.schedule('vayro-coupon-expiry', '7 * * * *', 'select private.run_coupon_expiry()');
exception when others then raise notice 'pg_cron not available: %', sqlerrm; end $$;
