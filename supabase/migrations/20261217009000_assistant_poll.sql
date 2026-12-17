-- VAYRO · 0090 · Assistant: polling fallback for the merchants' Facebook / Instagram DMs.
-- While VAYRO's Meta app is in development mode, Meta sends webhooks only for people who have a role on the app, so real
-- customers' messages never reach /api/meta/webhook. The poller (/api/cron/assistant-poll, every 2 minutes) reads each
-- connected page's Conversations API instead, stores the new messages exactly like the webhook does and lets the
-- assistant answer them. OFF by default:
--   on:  update public.assistant_poll_settings set enabled = true where id;
--   off: update public.assistant_poll_settings set enabled = false where id;
-- Diagnosis (read-only, never a token):
--   update public.assistant_poll_settings set diagnose_requested_at = now() where id;   -- within 2 minutes:
--   select last_diagnosis_at, last_diagnosis from public.assistant_poll_settings;

/** One row: the switch, the last run's summary and the diagnosis requests. */
create table public.assistant_poll_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  enabled_since timestamptz,                -- set by a trigger when switched on: older messages are never answered
  run_started_at timestamptz,               -- a run in progress (two runs never overlap)
  last_run_at timestamptz,
  last_run jsonb not null default '{}'::jsonb,   -- per channel: state, read, stored, error, back-off; replies tried / sent
  diagnose_requested_at timestamptz,        -- set it and the next cron run writes last_diagnosis
  diagnose_merchant_id uuid references public.merchants (id) on delete set null,  -- optional: only this business
  last_diagnosis text check (char_length(last_diagnosis) <= 60000),
  last_diagnosis_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.assistant_poll_settings (id) values (true) on conflict do nothing;
create trigger assistant_poll_settings_touch before update on public.assistant_poll_settings for each row execute function private.touch_updated_at();

create or replace function private.assistant_poll_switch()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.enabled and not old.enabled then new.enabled_since := now(); end if;
  return new;
end $$;
create trigger assistant_poll_settings_switch before update on public.assistant_poll_settings for each row execute function private.assistant_poll_switch();

-- platform admins read; every write goes through the server (service role) or SQL
alter table public.assistant_poll_settings enable row level security;
create policy "admins read assistant poll settings" on public.assistant_poll_settings for select to authenticated using ((select public.is_platform_admin()));
revoke all on public.assistant_poll_settings from anon, authenticated;
grant select on public.assistant_poll_settings to authenticated;

-- Polling state of each connected channel (not readable by merchants: the column grant of social_channels is unchanged).
alter table public.social_channels
  add column poll_since timestamptz,              -- set when polling first runs for the channel: older messages are never processed
  add column poll_cursor timestamptz,             -- newest conversation update fully read
  add column last_polled_at timestamptz,
  add column poll_error text check (char_length(poll_error) <= 500),
  add column poll_error_at timestamptz,
  add column poll_failures int not null default 0,
  add column poll_backoff_until timestamptz,      -- Meta refused (limit, block, permission, token): left alone until then
  add column subscription_status text check (char_length(subscription_status) <= 300),   -- the page's subscription to the app, as found
  add column subscription_checked_at timestamptz,
  add column subscribe_attempted_at timestamptz;  -- the poller subscribes a page once

-- A reconnected (or disconnected) channel starts polling afresh: never the messages that came before.
create or replace function private.social_channels_poll_reset()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.token_ciphertext is distinct from old.token_ciphertext or new.status is distinct from old.status then
    new.poll_since := null; new.poll_cursor := null; new.poll_error := null; new.poll_error_at := null;
    new.poll_failures := 0; new.poll_backoff_until := null;
    new.subscription_status := null; new.subscription_checked_at := null; new.subscribe_attempted_at := null;
  end if;
  return new;
end $$;
create trigger social_channels_poll_reset before update on public.social_channels for each row execute function private.social_channels_poll_reset();

-- One assistant turn per customer message, whichever path (webhook or poller) sees it first: respondToConversation
-- claims the newest customer message's time here before calling Claude.
alter table public.conversations add column answered_inbound_at timestamptz;

-- Poller: every 2 minutes (odd minutes, beside the ig-sales job), only while switched on or a diagnosis is waiting, and
-- the Meta app is configured. Same worker URL + CRON_SECRET (Vault) as the job worker.
do $$ begin perform cron.schedule('vayro-assistant-poll', '1-59/2 * * * *', $cron$
  select net.http_post(
    url := replace((select decrypted_secret from vault.decrypted_secrets where name = 'vayro_worker_url'), '/api/cron/jobs', '/api/cron/assistant-poll'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'vayro_cron_secret'), 'Content-Type', 'application/json'),
    body := '{}'::jsonb, timeout_milliseconds := 55000)
  where exists (select 1 from public.assistant_poll_settings where id and (enabled
      or (diagnose_requested_at is not null and (last_diagnosis_at is null or last_diagnosis_at < diagnose_requested_at))))
    and exists (select 1 from public.integrations where provider = 'meta' and merchant_id is null and secret_ciphertext is not null);
$cron$);
exception when others then raise notice 'pg_cron unavailable: %', sqlerrm; end $$;
