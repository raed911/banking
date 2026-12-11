-- VAYRO · 0061 · A Wallet campaign (or automation: birthday, win-back) that carries a coupon now gives each recipient
-- their own single-use copy: listed on the back of their loyalty card, linked in the Google message, addable to the Wallet.
-- One copy per customer per campaign, so a retried batch hands back the same coupon instead of a second one.

alter table public.issued_coupons add column campaign_id uuid references public.campaigns (id) on delete set null;
create unique index issued_coupons_campaign_customer_uq on public.issued_coupons (campaign_id, customer_id) where campaign_id is not null;

/** Server only (the campaign worker): same checks as issue_coupon, minus the staff permission. */
create or replace function public.issue_campaign_coupon(p_campaign_id uuid, p_card_id uuid, p_valid_days int default 7)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cp public.campaigns; c public.coupons; card public.loyalty_cards; ic public.issued_coupons; exp timestamptz;
begin
  select * into cp from public.campaigns where id = p_campaign_id;
  if not found or cp.coupon_id is null then return jsonb_build_object('ok', false, 'error', 'no_coupon'); end if;
  select * into card from public.loyalty_cards where id = p_card_id and merchant_id = cp.merchant_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'card_not_found'); end if;
  select * into ic from public.issued_coupons where campaign_id = cp.id and customer_id = card.customer_id;
  if found then
    return jsonb_build_object('ok', true, 'existing', true, 'id', ic.id, 'serial', ic.serial, 'token', ic.public_token, 'expires_at', ic.expires_at);
  end if;
  select * into c from public.coupons where id = cp.coupon_id and merchant_id = cp.merchant_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'coupon_not_found'); end if;
  if not private.merchant_is_entitled(c.merchant_id) then return jsonb_build_object('ok', false, 'error', 'subscription_inactive'); end if;
  if c.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'coupon_inactive'); end if;
  if c.ends_at is not null and now() > c.ends_at then return jsonb_build_object('ok', false, 'error', 'coupon_expired'); end if;
  if c.max_redemptions is not null and c.redemptions_count >= c.max_redemptions then return jsonb_build_object('ok', false, 'error', 'coupon_exhausted'); end if;
  if p_valid_days is null or p_valid_days < 1 or p_valid_days > 365 then return jsonb_build_object('ok', false, 'error', 'invalid_validity'); end if;
  exp := now() + make_interval(days => p_valid_days);
  if c.ends_at is not null and c.ends_at < exp then exp := c.ends_at; end if;
  -- the worker pushes the loyalty pass itself right after the message, so no wallet.update here
  insert into public.issued_coupons (merchant_id, coupon_id, customer_id, card_id, expires_at, campaign_id)
  values (c.merchant_id, c.id, card.customer_id, card.id, exp, cp.id) returning * into ic;
  return jsonb_build_object('ok', true, 'id', ic.id, 'serial', ic.serial, 'token', ic.public_token, 'expires_at', ic.expires_at);
end $$;
revoke all on function public.issue_campaign_coupon(uuid, uuid, int) from public, anon, authenticated;
grant execute on function public.issue_campaign_coupon(uuid, uuid, int) to service_role;
