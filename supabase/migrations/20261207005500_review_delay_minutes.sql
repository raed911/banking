-- VAYRO · Review request delay in minutes (0 = right after the visit), checked every minute.
alter table public.automations add column delay_minutes int not null default 120 check (delay_minutes between 0 and 4320);
update public.automations set delay_minutes = delay_hours * 60 where kind = 'review';
alter table public.automations drop column delay_hours;
grant insert (delay_minutes) on public.automations to authenticated;
grant update (delay_minutes) on public.automations to authenticated;

-- Every visit (earn) older than the delay, since the automation exists, not yet asked within the cooldown.
-- The cooldown check makes the 3-hour look-back safe to re-scan each minute (and catches up after an outage).
create or replace function private.run_review_requests(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.automations; cid uuid; n int; total int := 0; tz text;
begin
  for a in select * from public.automations where enabled and kind = 'review' loop
    if not private.merchant_is_entitled(a.merchant_id) then continue; end if;
    if not exists (select 1 from public.merchants where id = a.merchant_id and review_url is not null) then continue; end if;
    select timezone into tz from public.merchants where id = a.merchant_id;
    insert into public.campaigns (merchant_id, name, channel, status, segment, content, scheduled_at, automation_id)
    values (a.merchant_id, 'Demande d''avis · ' || to_char(p_now at time zone tz, 'DD/MM HH24:MI'), 'wallet', 'scheduled',
      jsonb_build_object('type', 'review', 'minutes', a.delay_minutes), jsonb_build_object('body', a.message), p_now, a.id)
    returning id into cid;
    insert into public.campaign_deliveries (merchant_id, campaign_id, customer_id)
    select distinct a.merchant_id, cid, t.customer_id
    from public.loyalty_transactions t
    join public.customers c on c.id = t.customer_id and c.deleted_at is null
    where t.merchant_id = a.merchant_id and t.kind = 'earn'
      and t.created_at <= p_now - make_interval(mins => a.delay_minutes)
      and t.created_at > p_now - make_interval(mins => a.delay_minutes) - interval '3 hours'
      and t.created_at >= a.created_at
      and not exists (select 1 from public.loyalty_transactions r where r.reversed_transaction_id = t.id)
      and exists (select 1 from public.wallet_passes w join public.loyalty_cards k on k.id = w.card_id where k.customer_id = t.customer_id and w.removed_at is null)
      and not exists (
        select 1 from public.campaign_deliveries d join public.campaigns x on x.id = d.campaign_id
        where d.customer_id = t.customer_id and x.automation_id = a.id and x.id <> cid
          and d.created_at > p_now - make_interval(days => a.cooldown_days));
    get diagnostics n = row_count;
    if n = 0 then
      delete from public.campaigns where id = cid;
      continue;
    end if;
    update public.campaigns set stats = jsonb_build_object('targeted', n, 'sent', 0, 'failed', 0) where id = cid;
    perform private.enqueue_job('campaign.send', jsonb_build_object('campaign_id', cid), 'campaign:' || cid::text);
    total := total + n;
    update public.automations set last_run_at = p_now, total_sent = total_sent + n where id = a.id;
  end loop;
  return jsonb_build_object('recipients', total);
end $$;

do $$ begin
  perform cron.unschedule('vayro-review-requests');
exception when others then null; end $$;
do $$ begin perform cron.schedule('vayro-review-requests', '* * * * *', 'select private.run_review_requests()');
exception when others then raise notice 'pg_cron unavailable: %', sqlerrm; end $$;
