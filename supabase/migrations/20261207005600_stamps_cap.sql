-- Stamps/visits cards stop at stamps_required: no stamp beyond a full card until the reward is used (it brings the card back to 0).
create or replace function private.apply_tx(
  p_card_id uuid, p_kind public.ledger_kind, p_amount int, p_idempotency_key text, p_actor uuid,
  p_location_id uuid default null, p_source text default 'dashboard', p_purchase_millimes bigint default null,
  p_note text default null, p_reward_id uuid default null, p_reversed uuid default null, p_enforce_rules boolean default true
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  card public.loyalty_cards;
  prog public.loyalty_programs;
  existing public.loyalty_transactions;
  tz text;
  delta int;
  last_earn timestamptz;
  earned_today int;
  actor_hour int;
  tx_id uuid;
begin
  select * into card from public.loyalty_cards where id = p_card_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'card_not_found'); end if;

  select * into existing from public.loyalty_transactions where merchant_id = card.merchant_id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'transaction_id', existing.id, 'balance', card.balance, 'amount', existing.amount);
  end if;

  if card.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'card_inactive'); end if;
  select * into prog from public.loyalty_programs where id = card.program_id;
  if prog.status <> 'active' and p_kind in ('earn', 'redeem') then return jsonb_build_object('ok', false, 'error', 'program_inactive'); end if;
  if not private.merchant_is_entitled(card.merchant_id) then return jsonb_build_object('ok', false, 'error', 'subscription_inactive'); end if;
  if p_location_id is not null and not exists (select 1 from public.locations where id = p_location_id and merchant_id = card.merchant_id) then
    return jsonb_build_object('ok', false, 'error', 'invalid_location');
  end if;

  select timezone into tz from public.merchants where id = card.merchant_id;

  if p_kind = 'earn' then
    if prog.type = 'points' and p_purchase_millimes is not null then
      delta := floor(p_purchase_millimes * prog.points_per_unit / 1000.0)::int;
    else
      delta := coalesce(p_amount, 1);
    end if;
    if delta <= 0 then return jsonb_build_object('ok', false, 'error', 'invalid_amount'); end if;

    if p_enforce_rules then
      if delta > prog.max_earn_per_transaction then
        perform private.flag(card.merchant_id, card.id, card.customer_id, 'max_per_transaction', 'medium', jsonb_build_object('requested', delta, 'max', prog.max_earn_per_transaction));
        return jsonb_build_object('ok', false, 'error', 'max_per_transaction', 'max', prog.max_earn_per_transaction);
      end if;

      select max(created_at) into last_earn from public.loyalty_transactions where card_id = card.id and kind = 'earn';
      if prog.cooldown_minutes > 0 and last_earn is not null and last_earn > now() - make_interval(mins => prog.cooldown_minutes) then
        perform private.flag(card.merchant_id, card.id, card.customer_id, 'cooldown', 'low', jsonb_build_object('last_earn', last_earn, 'cooldown_minutes', prog.cooldown_minutes));
        return jsonb_build_object('ok', false, 'error', 'cooldown', 'retry_at', last_earn + make_interval(mins => prog.cooldown_minutes));
      end if;

      select coalesce(sum(amount), 0) into earned_today from public.loyalty_transactions
      where card_id = card.id and kind = 'earn' and created_at >= (date_trunc('day', now() at time zone tz) at time zone tz);
      if earned_today + delta > prog.max_earn_per_day then
        perform private.flag(card.merchant_id, card.id, card.customer_id, 'daily_limit', 'medium', jsonb_build_object('earned_today', earned_today, 'requested', delta, 'max', prog.max_earn_per_day));
        return jsonb_build_object('ok', false, 'error', 'daily_limit', 'max', prog.max_earn_per_day);
      end if;

      if p_actor is not null then
        select count(*) into actor_hour from public.loyalty_transactions
        where merchant_id = card.merchant_id and performed_by = p_actor and kind = 'earn' and created_at > now() - interval '1 hour';
        if actor_hour >= 120 then
          perform private.flag(card.merchant_id, card.id, card.customer_id, 'employee_velocity', 'high', jsonb_build_object('earn_last_hour', actor_hour));
        end if;
      end if;
    end if;

    if prog.type in ('stamps', 'visits') and card.balance + delta > prog.stamps_required then
      return jsonb_build_object('ok', false, 'error', case when card.balance >= prog.stamps_required then 'card_full' else 'over_required' end,
        'balance', card.balance, 'max', prog.stamps_required - card.balance);
    end if;
  elsif p_kind = 'redeem' then
    delta := -abs(p_amount);
    if card.balance + delta < 0 then return jsonb_build_object('ok', false, 'error', 'insufficient_balance', 'balance', card.balance); end if;
  else -- adjust / reverse / expire
    delta := p_amount;
    if delta = 0 then return jsonb_build_object('ok', false, 'error', 'invalid_amount'); end if;
    if p_kind = 'adjust' and delta > 0 and prog.type in ('stamps', 'visits') and card.balance + delta > prog.stamps_required then
      return jsonb_build_object('ok', false, 'error', case when card.balance >= prog.stamps_required then 'card_full' else 'over_required' end,
        'balance', card.balance, 'max', prog.stamps_required - card.balance);
    end if;
    if card.balance + delta < 0 then return jsonb_build_object('ok', false, 'error', 'insufficient_balance', 'balance', card.balance); end if;
  end if;

  insert into public.loyalty_transactions (merchant_id, card_id, customer_id, program_id, kind, amount, balance_after, purchase_amount_millimes,
    reward_id, location_id, performed_by, source, idempotency_key, reversed_transaction_id, note)
  values (card.merchant_id, card.id, card.customer_id, card.program_id, p_kind, delta, card.balance + delta, p_purchase_millimes,
    p_reward_id, p_location_id, p_actor, p_source, p_idempotency_key, p_reversed, p_note)
  returning id into tx_id;

  update public.loyalty_cards set
    balance = balance + delta,
    lifetime_earned = lifetime_earned + greatest(delta, 0) * (p_kind = 'earn')::int,
    lifetime_redeemed = lifetime_redeemed + (case when p_kind = 'redeem' then -delta else 0 end),
    rewards_earned = rewards_earned + (p_kind = 'redeem')::int,
    last_activity_at = now()
  where id = card.id;

  if p_kind = 'earn' then
    update public.customers set last_visit_at = now(), total_visits = total_visits + 1 where id = card.customer_id;
  end if;

  perform private.enqueue_job('wallet.update', jsonb_build_object('card_id', card.id), 'card:' || card.id::text, interval '2 seconds');

  return jsonb_build_object('ok', true, 'transaction_id', tx_id, 'amount', delta, 'balance', card.balance + delta,
    'stamps_required', prog.stamps_required, 'program_type', prog.type);
end $$;
