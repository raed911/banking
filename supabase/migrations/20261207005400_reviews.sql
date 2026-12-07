-- VAYRO · Reviews: post-visit review request on the Wallet card, Google review link + private feedback.
-- Google policy: every customer gets the same choice (no filtering by satisfaction, no reward for a review).

-- 1) The review request is a third automation kind, run hourly a few hours after a visit.
alter table public.automations drop constraint automations_kind_check;
alter table public.automations add constraint automations_kind_check check (kind in ('winback', 'birthday', 'review'));
alter table public.automations add column delay_hours int not null default 2 check (delay_hours between 1 and 72);
grant insert (delay_hours) on public.automations to authenticated;
grant update (delay_hours) on public.automations to authenticated;

-- 2) Private feedback sent to the business.
create table public.customer_feedback (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  customer_id uuid references public.customers (id) on delete set null,
  card_id uuid references public.loyalty_cards (id) on delete set null,
  rating smallint check (rating between 1 and 5),
  message text not null check (char_length(message) between 1 and 1000),
  contact text check (char_length(contact) <= 120),
  source text not null default 'card' check (source in ('card', 'qr')),
  status text not null default 'new' check (status in ('new', 'handled')),
  created_at timestamptz not null default now()
);
create index customer_feedback_merchant_idx on public.customer_feedback (merchant_id, created_at desc);
alter table public.customer_feedback enable row level security;
alter table public.customer_feedback force row level security;
grant select on public.customer_feedback to authenticated;
grant update (status) on public.customer_feedback to authenticated;
grant all on public.customer_feedback to service_role;
create policy "platform admins read all" on public.customer_feedback for select to authenticated using ((select public.is_platform_admin()));
create policy "members read" on public.customer_feedback for select to authenticated using ((select public.has_merchant_permission(merchant_id, 'customers.view')));
create policy "managers update" on public.customer_feedback for update to authenticated using ((select public.has_merchant_permission(merchant_id, 'customers.manage')));

-- 3) Clicks on "Leave a Google review" (we cannot see the review itself, only that the customer went there).
create table public.review_clicks (
  id bigint generated always as identity primary key,
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  customer_id uuid references public.customers (id) on delete set null,
  source text not null default 'card' check (source in ('card', 'qr')),
  created_at timestamptz not null default now()
);
create index review_clicks_merchant_idx on public.review_clicks (merchant_id, created_at desc);
alter table public.review_clicks enable row level security;
alter table public.review_clicks force row level security;
grant select on public.review_clicks to authenticated;
grant all on public.review_clicks to service_role;
create policy "members read" on public.review_clicks for select to authenticated using ((select public.has_merchant_permission(merchant_id, 'customers.view')));

-- Who is asking: a card (personal link) or the business QR code.
create or replace function private.review_context(p_token text, p_merchant uuid)
returns table (merchant_id uuid, customer_id uuid, card_id uuid, source text) language sql stable security definer set search_path = '' as $$
  select k.merchant_id, k.customer_id, k.id, 'card' from public.loyalty_cards k
  where p_token is not null and k.public_token = p_token
  union all
  select m.id, null::uuid, null::uuid, 'qr' from public.merchants m
  where p_token is null and m.id = p_merchant and m.status = 'active'
  limit 1;
$$;

/** Public page data: business name, logo, whether a Google link exists. */
create or replace function public.review_page(p_token text default null, p_merchant uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ok', true, 'name', m.name, 'logo_path', m.logo_path, 'brand_color', m.brand_color, 'has_google', m.review_url is not null, 'source', x.source)
  from private.review_context(p_token, p_merchant) x join public.merchants m on m.id = x.merchant_id;
$$;

/** Logs the click and returns the Google review link. */
create or replace function public.review_google(p_token text default null, p_merchant uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare x record; url text;
begin
  select * into x from private.review_context(p_token, p_merchant);
  if x.merchant_id is null then return null; end if;
  select review_url into url from public.merchants where id = x.merchant_id;
  if url is null then return null; end if;
  if not exists (select 1 from public.review_clicks c where c.merchant_id = x.merchant_id and c.customer_id is not distinct from x.customer_id
                 and x.customer_id is not null and c.created_at > now() - interval '1 hour') then
    insert into public.review_clicks (merchant_id, customer_id, source) values (x.merchant_id, x.customer_id, x.source);
  end if;
  return url;
end $$;

/** Private message to the business (rate-limited). */
create or replace function public.submit_feedback(p_token text, p_merchant uuid, p_rating int, p_message text, p_contact text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  select * into x from private.review_context(p_token, p_merchant);
  if x.merchant_id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if char_length(btrim(coalesce(p_message, ''))) not between 1 and 1000 or (p_rating is not null and p_rating not between 1 and 5) then
    return jsonb_build_object('ok', false, 'error', 'validation');
  end if;
  if (x.card_id is not null and (select count(*) from public.customer_feedback f where f.card_id = x.card_id and f.created_at > now() - interval '1 day') >= 3)
     or (x.card_id is null and (select count(*) from public.customer_feedback f where f.merchant_id = x.merchant_id and f.source = 'qr' and f.created_at > now() - interval '10 minutes') >= 10) then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;
  insert into public.customer_feedback (merchant_id, customer_id, card_id, rating, message, contact, source)
  values (x.merchant_id, x.customer_id, x.card_id, p_rating, btrim(p_message), nullif(btrim(coalesce(p_contact, '')), ''), x.source);
  insert into public.notifications (merchant_id, type, title, body, link)
  values (x.merchant_id, 'feedback.new', 'Nouveau message d''un client' || coalesce(' (' || p_rating || '★)', ''), left(btrim(p_message), 200), '/dashboard/reviews');
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.review_page(text, uuid) from public;
revoke all on function public.review_google(text, uuid) from public;
revoke all on function public.submit_feedback(text, uuid, int, text, text) from public;
grant execute on function public.review_page(text, uuid) to anon, authenticated, service_role;
grant execute on function public.review_google(text, uuid) to anon, authenticated, service_role;
grant execute on function public.submit_feedback(text, uuid, int, text, text) to anon, authenticated, service_role;

-- 4) The daily automations skip the review kind (it runs hourly below).
create or replace function private.run_automations()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.automations; cid uuid; n int; total int := 0; ran int := 0; tz text;
begin
  for a in select * from public.automations where enabled and kind in ('winback', 'birthday') and (last_run_at is null or last_run_at < now() - interval '20 hours') loop
    if not private.merchant_is_entitled(a.merchant_id) then continue; end if;
    select timezone into tz from public.merchants where id = a.merchant_id;
    insert into public.campaigns (merchant_id, name, channel, status, segment, content, coupon_id, scheduled_at, automation_id)
    values (a.merchant_id, case a.kind when 'winback' then 'Relance automatique' else 'Anniversaire' end || ' · ' || to_char(now() at time zone tz, 'DD/MM'),
      a.channel, 'scheduled', jsonb_build_object('type', a.kind, 'days', a.inactive_days), jsonb_build_object('body', a.message), a.coupon_id, now(), a.id)
    returning id into cid;
    insert into public.campaign_deliveries (merchant_id, campaign_id, customer_id)
    select a.merchant_id, cid, s.customer_id
    from private.segment_customers(a.merchant_id,
      case a.kind when 'winback' then jsonb_build_object('type', 'inactive', 'days', a.inactive_days) else jsonb_build_object('type', 'birthday_month') end,
      true, a.channel::text) s
    join public.customers c on c.id = s.customer_id
    where (a.kind <> 'birthday' or (extract(day from c.birthday) = extract(day from now() at time zone tz)))
      and not exists (
        select 1 from public.campaign_deliveries d join public.campaigns x on x.id = d.campaign_id
        where d.customer_id = s.customer_id and x.automation_id = a.id and x.id <> cid
          and d.created_at > now() - make_interval(days => a.cooldown_days));
    get diagnostics n = row_count;
    if n = 0 then
      delete from public.campaigns where id = cid;
    else
      update public.campaigns set stats = jsonb_build_object('targeted', n, 'sent', 0, 'failed', 0) where id = cid;
      perform private.enqueue_job('campaign.send', jsonb_build_object('campaign_id', cid), 'campaign:' || cid::text);
      total := total + n;
    end if;
    update public.automations set last_run_at = now(), total_sent = total_sent + n where id = a.id;
    ran := ran + 1;
  end loop;
  return jsonb_build_object('automations', ran, 'recipients', total);
end $$;

-- 5) Hourly: customers who earned on their card between delay and delay+1 h ago, with a Wallet pass,
--    not asked within the cooldown. A service message about their own visit (no marketing consent needed),
--    sent on the Wallet card only, at most once per cooldown.
create or replace function private.run_review_requests(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.automations; cid uuid; n int; total int := 0; tz text;
begin
  for a in select * from public.automations where enabled and kind = 'review' and (last_run_at is null or last_run_at < p_now - interval '50 minutes') loop
    if not private.merchant_is_entitled(a.merchant_id) then continue; end if;
    if not exists (select 1 from public.merchants where id = a.merchant_id and review_url is not null) then continue; end if;
    select timezone into tz from public.merchants where id = a.merchant_id;
    insert into public.campaigns (merchant_id, name, channel, status, segment, content, scheduled_at, automation_id)
    values (a.merchant_id, 'Demande d''avis · ' || to_char(p_now at time zone tz, 'DD/MM HH24:MI'), 'wallet', 'scheduled',
      jsonb_build_object('type', 'review', 'hours', a.delay_hours), jsonb_build_object('body', a.message), p_now, a.id)
    returning id into cid;
    insert into public.campaign_deliveries (merchant_id, campaign_id, customer_id)
    select distinct a.merchant_id, cid, t.customer_id
    from public.loyalty_transactions t
    join public.customers c on c.id = t.customer_id and c.deleted_at is null
    where t.merchant_id = a.merchant_id and t.kind = 'earn'
      and t.created_at <= p_now - make_interval(hours => a.delay_hours)
      and t.created_at > p_now - make_interval(hours => a.delay_hours) - interval '1 hour'
      and not exists (select 1 from public.loyalty_transactions r where r.reversed_transaction_id = t.id)
      and exists (select 1 from public.wallet_passes w join public.loyalty_cards k on k.id = w.card_id where k.customer_id = t.customer_id and w.removed_at is null)
      and not exists (
        select 1 from public.campaign_deliveries d join public.campaigns x on x.id = d.campaign_id
        where d.customer_id = t.customer_id and x.automation_id = a.id and x.id <> cid
          and d.created_at > p_now - make_interval(days => a.cooldown_days));
    get diagnostics n = row_count;
    if n = 0 then
      delete from public.campaigns where id = cid;
    else
      update public.campaigns set stats = jsonb_build_object('targeted', n, 'sent', 0, 'failed', 0) where id = cid;
      perform private.enqueue_job('campaign.send', jsonb_build_object('campaign_id', cid), 'campaign:' || cid::text);
      total := total + n;
    end if;
    update public.automations set last_run_at = p_now, total_sent = total_sent + n where id = a.id;
  end loop;
  return jsonb_build_object('recipients', total);
end $$;

do $$ begin perform cron.schedule('vayro-review-requests', '7 * * * *', 'select private.run_review_requests()');
exception when others then raise notice 'pg_cron unavailable: %', sqlerrm; end $$;
