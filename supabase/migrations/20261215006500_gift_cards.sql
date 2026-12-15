-- VAYRO · 0065 · Cartes cadeaux.
-- The business sends a gift card by e-mail (what is offered, optional amount, who offers it, a message).
-- The person who receives it opens the link and enters first name, phone and birthday: they get a Wallet gift pass
-- (not a loyalty card), bound to that phone. In store it is used once, and only with the same phone number.

create table public.gift_cards (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  serial text not null unique default ('G' || private.random_code(11)),       -- 12 characters: never confused with a card code (10)
  public_token text not null unique default private.random_token(24),        -- the secret link sent by e-mail
  title text not null check (char_length(btrim(title)) between 1 and 80),     -- what is offered ("Soin visage + brushing")
  amount_millimes bigint check (amount_millimes is null or amount_millimes between 1 and 100000000),
  message text check (char_length(message) <= 500),
  sender_name text check (char_length(sender_name) <= 60),
  recipient_name text check (char_length(recipient_name) <= 60),
  recipient_email extensions.citext not null check (char_length(recipient_email::text) between 3 and 254),
  status text not null default 'sent' check (status in ('sent', 'claimed', 'used', 'expired', 'cancelled')),
  expires_at timestamptz,
  customer_id uuid references public.customers (id) on delete set null,
  holder_name text check (char_length(holder_name) <= 121),
  holder_phone text check (holder_phone ~ '^\+[1-9][0-9]{6,14}$'),
  claimed_at timestamptz,
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null,
  used_location_id uuid references public.locations (id) on delete set null,
  used_key text,
  email_sent_at timestamptz,
  email_error text,
  resend_count int not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gift_cards_holder_ck check (status not in ('claimed', 'used') or holder_phone is not null)
);
create trigger gift_cards_touch before update on public.gift_cards for each row execute function private.touch_updated_at();
create index gift_cards_merchant_idx on public.gift_cards (merchant_id, created_at desc);
create index gift_cards_holder_idx on public.gift_cards (merchant_id, holder_phone) where holder_phone is not null;
create index gift_cards_expiry_idx on public.gift_cards (expires_at) where status in ('sent', 'claimed');

alter table public.gift_cards enable row level security; alter table public.gift_cards force row level security;
grant all on public.gift_cards to service_role;
grant select on public.gift_cards to authenticated;
-- staff who use or manage coupons see gift cards; every write goes through the functions below
create policy "staff read gift cards" on public.gift_cards for select to authenticated
  using ((select public.has_merchant_permission(merchant_id, 'coupons.redeem')) or (select public.has_merchant_permission(merchant_id, 'coupons.manage')));

-- a customer can now come from a gift card
alter table public.customers drop constraint customers_source_check;
alter table public.customers add constraint customers_source_check check (source in ('dashboard', 'enrollment', 'import', 'api', 'scanner', 'gift'));

-- a Wallet pass now belongs to a loyalty card, an issued coupon OR a gift card
alter table public.wallet_passes add column gift_card_id uuid references public.gift_cards (id) on delete cascade;
alter table public.wallet_passes drop constraint wallet_pass_owner_ck;
alter table public.wallet_passes add constraint wallet_pass_owner_ck check (num_nonnulls(card_id, issued_coupon_id, gift_card_id) = 1);
create index wallet_passes_gift_idx on public.wallet_passes (gift_card_id) where gift_card_id is not null;

/** The business creates a gift card; the e-mail to the person who receives it is queued at once. */
create or replace function public.create_gift_card(
  p_merchant_id uuid, p_title text, p_amount_millimes bigint, p_message text, p_sender_name text,
  p_recipient_name text, p_recipient_email text, p_expires_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.gift_cards; v_email text := lower(btrim(coalesce(p_recipient_email, '')));
begin
  if not public.has_merchant_permission(p_merchant_id, 'coupons.manage') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if not private.merchant_is_entitled(p_merchant_id) then return jsonb_build_object('ok', false, 'error', 'subscription_inactive'); end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 80
     or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254
     or (p_amount_millimes is not null and p_amount_millimes not between 1 and 100000000)
     or char_length(coalesce(p_message, '')) > 500 or char_length(coalesce(p_sender_name, '')) > 60 or char_length(coalesce(p_recipient_name, '')) > 60
     or (p_expires_at is not null and (p_expires_at < now() + interval '1 day' or p_expires_at > now() + interval '3 years')) then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;
  if (select count(*) from public.gift_cards where merchant_id = p_merchant_id and created_at > now() - interval '1 day') >= 200 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;
  insert into public.gift_cards (merchant_id, title, amount_millimes, message, sender_name, recipient_name, recipient_email, expires_at, created_by)
  values (p_merchant_id, btrim(p_title), p_amount_millimes, nullif(btrim(coalesce(p_message, '')), ''), nullif(btrim(coalesce(p_sender_name, '')), ''),
          nullif(btrim(coalesce(p_recipient_name, '')), ''), v_email, p_expires_at, auth.uid())
  returning * into g;
  perform private.enqueue_job('email.gift', jsonb_build_object('gift_card_id', g.id), 'gift-email:' || g.id::text);
  return jsonb_build_object('ok', true, 'id', g.id, 'token', g.public_token, 'serial', g.serial);
end $$;

/** Sends the e-mail again (optionally to a corrected address while the card is not activated yet). */
create or replace function public.resend_gift_card(p_id uuid, p_email text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.gift_cards; v_email text := lower(btrim(coalesce(p_email, '')));
begin
  select * into g from public.gift_cards where id = p_id for update;
  if not found or not public.has_merchant_permission(g.merchant_id, 'coupons.manage') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if g.status not in ('sent', 'claimed') or (g.expires_at is not null and g.expires_at <= now()) then return jsonb_build_object('ok', false, 'error', 'not_active'); end if;
  if g.resend_count >= 5 then return jsonb_build_object('ok', false, 'error', 'too_many'); end if;
  if v_email <> '' then
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then return jsonb_build_object('ok', false, 'error', 'validation'); end if;
    if g.status <> 'sent' and v_email <> g.recipient_email::text then return jsonb_build_object('ok', false, 'error', 'already_claimed'); end if;
  end if;
  update public.gift_cards set recipient_email = case when v_email <> '' then v_email else recipient_email end,
    resend_count = resend_count + 1, email_error = null where id = g.id;
  perform private.enqueue_job('email.gift', jsonb_build_object('gift_card_id', g.id), 'gift-email:' || g.id::text);
  return jsonb_build_object('ok', true);
end $$;

/** Withdraws a gift card (wrong person, refunded…); an installed pass turns void. */
create or replace function public.cancel_gift_card(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.gift_cards;
begin
  select * into g from public.gift_cards where id = p_id for update;
  if not found or not public.has_merchant_permission(g.merchant_id, 'coupons.manage') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if g.status not in ('sent', 'claimed') then return jsonb_build_object('ok', false, 'error', 'not_active'); end if;
  update public.gift_cards set status = 'cancelled' where id = g.id;
  perform private.enqueue_job('gift.wallet', jsonb_build_object('gift_card_id', g.id), 'gift:' || g.id::text);
  return jsonb_build_object('ok', true);
end $$;

/**
 * The person who received the gift activates it (server only, after rate limiting): first name, phone, birthday.
 * They become a customer of the business (found by phone, or created) but get no loyalty card.
 * The first phone wins: opening the link again only works with that same phone.
 */
create or replace function public.claim_gift_card(
  p_token text, p_first_name text, p_last_name text, p_phone text, p_birthday date, p_marketing_consent boolean, p_locale text default 'fr')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.gift_cards; m public.merchants; cust uuid; v_email text; v_first text := btrim(coalesce(p_first_name, '')); v_last text := nullif(btrim(coalesce(p_last_name, '')), '');
begin
  select * into g from public.gift_cards where public_token = p_token for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into m from public.merchants where id = g.merchant_id;
  if m.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'unavailable'); end if;
  if char_length(v_first) not between 1 and 60 or char_length(coalesce(v_last, '')) > 60 or coalesce(p_phone, '') !~ '^\+[1-9][0-9]{6,14}$'
     or p_birthday is null or p_birthday < date '1900-01-01' or p_birthday > current_date then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;
  if g.status in ('claimed', 'used') then
    if g.holder_phone = p_phone then return jsonb_build_object('ok', true, 'already', true, 'serial', g.serial); end if;
    return jsonb_build_object('ok', false, 'error', 'already_claimed');
  end if;
  if g.status = 'cancelled' then return jsonb_build_object('ok', false, 'error', 'cancelled'); end if;
  if g.status = 'expired' or (g.expires_at is not null and g.expires_at <= now()) then return jsonb_build_object('ok', false, 'error', 'expired'); end if;

  select id into cust from public.customers where merchant_id = g.merchant_id and phone = p_phone and deleted_at is null limit 1;
  -- the e-mail the gift was sent to, unless another customer already uses it
  v_email := case when exists (select 1 from public.customers c where c.merchant_id = g.merchant_id and c.email = g.recipient_email and c.deleted_at is null) then null else g.recipient_email::text end;
  if cust is null then
    insert into public.customers (merchant_id, first_name, last_name, phone, email, birthday, locale, marketing_consent, consent_at, source)
    values (g.merchant_id, v_first, v_last, p_phone, v_email, p_birthday, case when p_locale in ('fr', 'ar', 'en') then p_locale else 'fr' end,
            coalesce(p_marketing_consent, false), case when p_marketing_consent then now() end, 'gift')
    returning id into cust;
  else
    update public.customers c set
      last_name = coalesce(c.last_name, v_last),
      birthday = coalesce(c.birthday, p_birthday),
      email = coalesce(c.email, v_email),
      marketing_consent = c.marketing_consent or coalesce(p_marketing_consent, false),
      consent_at = case when not c.marketing_consent and p_marketing_consent then now() else c.consent_at end
    where c.id = cust;
  end if;

  update public.gift_cards set status = 'claimed', claimed_at = now(), holder_phone = p_phone, customer_id = cust,
    holder_name = left(v_first || coalesce(' ' || v_last, ''), 121)
  where id = g.id;
  insert into public.notifications (merchant_id, type, title, body, link)
  values (g.merchant_id, 'gift.claimed', 'Carte cadeau activée 🎁', left(v_first || coalesce(' ' || v_last, '') || ' a activé « ' || g.title || ' ».', 200), '/dashboard/gift-cards');
  return jsonb_build_object('ok', true, 'serial', g.serial);
end $$;

/** Uses a gift card once in store: scanned (QR "VYG.<serial>") or typed, and only with the phone it was activated with. */
create or replace function public.redeem_gift_card(p_merchant_id uuid, p_serial text, p_phone text, p_idempotency_key text, p_location_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare g public.gift_cards;
begin
  if not public.has_merchant_permission(p_merchant_id, 'coupons.redeem') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if not private.merchant_is_entitled(p_merchant_id) then return jsonb_build_object('ok', false, 'error', 'subscription_inactive'); end if;
  select * into g from public.gift_cards where merchant_id = p_merchant_id and serial = upper(btrim(p_serial)) for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'gift_not_found'); end if;
  if g.status = 'used' then
    if g.used_key is not null and g.used_key = p_idempotency_key then
      return jsonb_build_object('ok', true, 'duplicate', true, 'title', g.title, 'amount_millimes', g.amount_millimes);
    end if;
    return jsonb_build_object('ok', false, 'error', 'gift_already_used', 'used_at', g.used_at);
  end if;
  if g.status = 'sent' then return jsonb_build_object('ok', false, 'error', 'gift_not_claimed'); end if;
  if g.status = 'cancelled' then return jsonb_build_object('ok', false, 'error', 'gift_cancelled'); end if;
  if g.status = 'expired' then return jsonb_build_object('ok', false, 'error', 'gift_expired'); end if;
  if g.expires_at is not null and g.expires_at <= now() then
    update public.gift_cards set status = 'expired' where id = g.id;
    perform private.enqueue_job('gift.wallet', jsonb_build_object('gift_card_id', g.id), 'gift:' || g.id::text);
    return jsonb_build_object('ok', false, 'error', 'gift_expired');
  end if;
  if g.holder_phone is distinct from p_phone then return jsonb_build_object('ok', false, 'error', 'gift_phone_mismatch'); end if;
  if p_location_id is not null and not exists (select 1 from public.locations where id = p_location_id and merchant_id = p_merchant_id) then p_location_id := null; end if;
  update public.gift_cards set status = 'used', used_at = now(), used_by = auth.uid(), used_location_id = p_location_id, used_key = p_idempotency_key where id = g.id;
  perform private.enqueue_job('gift.wallet', jsonb_build_object('gift_card_id', g.id), 'gift:' || g.id::text);
  return jsonb_build_object('ok', true, 'title', g.title, 'amount_millimes', g.amount_millimes, 'holder_name', g.holder_name);
end $$;

revoke all on function public.create_gift_card(uuid, text, bigint, text, text, text, text, timestamptz), public.resend_gift_card(uuid, text),
  public.cancel_gift_card(uuid), public.claim_gift_card(text, text, text, text, date, boolean, text), public.redeem_gift_card(uuid, text, text, text, uuid) from public, anon;
grant execute on function public.create_gift_card(uuid, text, bigint, text, text, text, text, timestamptz), public.resend_gift_card(uuid, text),
  public.cancel_gift_card(uuid), public.redeem_gift_card(uuid, text, text, text, uuid) to authenticated;
revoke all on function public.claim_gift_card(text, text, text, text, date, boolean, text) from authenticated;
grant execute on function public.claim_gift_card(text, text, text, text, date, boolean, text) to service_role;

/** Hourly: gift cards past their date expire (an installed pass shows it). */
create or replace function private.run_gift_card_expiry()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in update public.gift_cards set status = 'expired' where status in ('sent', 'claimed') and expires_at is not null and expires_at <= now() returning id, holder_phone
  loop
    if r.holder_phone is not null then perform private.enqueue_job('gift.wallet', jsonb_build_object('gift_card_id', r.id), 'gift:' || r.id::text); end if;
    n := n + 1;
  end loop;
  return jsonb_build_object('expired', n);
end $$;
do $$ begin perform cron.schedule('vayro-gift-card-expiry', '9 * * * *', 'select private.run_gift_card_expiry()');
exception when others then raise notice 'pg_cron not available: %', sqlerrm; end $$;
