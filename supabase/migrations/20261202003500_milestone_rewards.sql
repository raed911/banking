-- VAYRO · 0035 · Milestone gifts on the way: e.g. a gift at stamp 4, and the customer keeps going to the full card.
-- A milestone reward does not use up stamps; it can be claimed once per card cycle (a cycle ends when a regular reward is redeemed).

alter table public.rewards add column is_milestone boolean not null default false;
grant insert (is_milestone) on public.rewards to authenticated;
grant update (is_milestone) on public.rewards to authenticated;

alter table public.reward_redemptions add column idempotency_key text;
create unique index reward_redemptions_idem on public.reward_redemptions (merchant_id, idempotency_key) where idempotency_key is not null;

/** Milestone rewards already claimed on this card since its last regular reward. */
create or replace function private.claimed_milestones(p_card_id uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  with cycle_start as (
    select coalesce(max(rr.created_at), '-infinity'::timestamptz) as at
    from public.reward_redemptions rr join public.rewards r on r.id = rr.reward_id
    where rr.card_id = p_card_id and not r.is_milestone and rr.status <> 'canceled'
  )
  select coalesce(array_agg(distinct rr.reward_id), '{}')
  from public.reward_redemptions rr join public.rewards r on r.id = rr.reward_id, cycle_start
  where rr.card_id = p_card_id and r.is_milestone and rr.status <> 'canceled' and rr.created_at > cycle_start.at;
$$;

/** For staff screens: which milestone gifts this card has already received in the current cycle. */
create or replace function public.card_claimed_milestones(p_card_id uuid)
returns uuid[] language plpgsql stable security definer set search_path = '' as $$
declare m uuid;
begin
  select merchant_id into m from public.loyalty_cards where id = p_card_id;
  if m is null or not public.is_merchant_member(m) then return '{}'; end if;
  return private.claimed_milestones(p_card_id);
end $$;
revoke all on function public.card_claimed_milestones(uuid) from public, anon;
grant execute on function public.card_claimed_milestones(uuid) to authenticated;

create or replace function public.redeem_reward(p_card_id uuid, p_reward_id uuid, p_idempotency_key text, p_location_id uuid default null, p_source text default 'dashboard')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  card public.loyalty_cards;
  rw public.rewards;
  result jsonb;
  redemption_id uuid;
  redemption_code text;
begin
  select * into card from public.loyalty_cards where id = p_card_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'card_not_found'); end if;
  if not public.has_merchant_permission(card.merchant_id, 'rewards.redeem') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;

  select * into rw from public.rewards where id = p_reward_id for update;
  if not found or rw.program_id <> card.program_id then return jsonb_build_object('ok', false, 'error', 'reward_not_found'); end if;

  -- milestone gift: stamps stay on the card, once per cycle
  if rw.is_milestone then
    select id, code into redemption_id, redemption_code from public.reward_redemptions where merchant_id = card.merchant_id and idempotency_key = p_idempotency_key;
    if found then return jsonb_build_object('ok', true, 'duplicate', true, 'milestone', true, 'balance', card.balance, 'reward', rw.name, 'redemption_code', redemption_code); end if;
    perform 1 from public.loyalty_cards where id = card.id for update;
    if not rw.is_active then return jsonb_build_object('ok', false, 'error', 'reward_inactive'); end if;
    if rw.stock is not null and rw.stock <= 0 then return jsonb_build_object('ok', false, 'error', 'out_of_stock'); end if;
    if card.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'card_inactive'); end if;
    if card.balance < rw.cost then return jsonb_build_object('ok', false, 'error', 'insufficient_balance'); end if;
    if rw.id = any(private.claimed_milestones(card.id)) then return jsonb_build_object('ok', false, 'error', 'milestone_claimed'); end if;
    if rw.stock is not null then update public.rewards set stock = stock - 1 where id = rw.id; end if;
    insert into public.reward_redemptions (merchant_id, reward_id, card_id, customer_id, status, redeemed_at, redeemed_by, location_id, idempotency_key)
    values (card.merchant_id, rw.id, card.id, card.customer_id, 'redeemed', now(), auth.uid(), p_location_id, p_idempotency_key)
    returning id, code into redemption_id, redemption_code;
    perform private.enqueue_job('wallet.update', jsonb_build_object('card_id', card.id), 'card:' || card.id::text, interval '2 seconds');
    return jsonb_build_object('ok', true, 'milestone', true, 'balance', card.balance, 'redemption_id', redemption_id, 'redemption_code', redemption_code, 'reward', rw.name);
  end if;

  if exists (select 1 from public.loyalty_transactions where merchant_id = card.merchant_id and idempotency_key = p_idempotency_key) then
    return private.apply_tx(p_card_id, 'redeem', rw.cost, p_idempotency_key, auth.uid());
  end if;
  if not rw.is_active then return jsonb_build_object('ok', false, 'error', 'reward_inactive'); end if;
  if rw.stock is not null and rw.stock <= 0 then return jsonb_build_object('ok', false, 'error', 'out_of_stock'); end if;

  result := private.apply_tx(p_card_id, 'redeem', rw.cost, p_idempotency_key, auth.uid(), p_location_id, p_source, null, rw.name, rw.id);
  if not (result ->> 'ok')::boolean then return result; end if;

  if rw.stock is not null then update public.rewards set stock = stock - 1 where id = rw.id; end if;
  insert into public.reward_redemptions (merchant_id, reward_id, card_id, customer_id, transaction_id, status, redeemed_at, redeemed_by, location_id)
  values (card.merchant_id, rw.id, card.id, card.customer_id, (result ->> 'transaction_id')::uuid, 'redeemed', now(), auth.uid(), p_location_id)
  returning id, code into redemption_id, redemption_code;
  return result || jsonb_build_object('redemption_id', redemption_id, 'redemption_code', redemption_code, 'reward', rw.name);
end $$;
