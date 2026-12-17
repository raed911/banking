-- VAYRO · 0066 · مساعد المبيعات: a sales assistant for VAYRO's OWN Instagram DMs (account vayrocard.company).
-- Trial mode: a poller reads new DMs, Claude writes ONE draft reply per conversation, and the platform admin
-- sends it (as-is or edited) or dismisses it from /admin/ig-sales. Nothing is sent to a customer automatically.
-- Platform-admin only: no merchant data here.

-- the Instagram access token of the «Vayro studio» Meta app lives in the encrypted integration store
alter table public.integrations drop constraint if exists integrations_provider_check;
alter table public.integrations add constraint integrations_provider_check
  check (provider in ('apple_wallet', 'google_wallet', 'resend', 'sms', 'payment', 'meta', 'anthropic', 'instagram_vayro'));

/** One row: the switches of the sales assistant. */
create table public.ig_sales_settings (
  id boolean primary key default true check (id),
  mode text not null default 'draft' check (mode in ('draft', 'auto')),   -- 'auto' is reserved for later: only 'draft' is used
  enabled boolean not null default true,                                   -- kill switch for draft generation
  hourly_cap int not null default 20 check (hourly_cap between 0 and 1000),
  daily_cap int not null default 150 check (daily_cap between 0 and 10000),
  model text not null default 'claude-sonnet-5-5' check (model in ('claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5')),
  last_polled_at timestamptz,
  last_poll_error text check (char_length(last_poll_error) <= 500),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.ig_sales_settings (id) values (true) on conflict do nothing;
create trigger ig_sales_settings_touch before update on public.ig_sales_settings for each row execute function private.touch_updated_at();

/** One Instagram conversation with a prospect. `messages` keeps the last ~20 messages read from Instagram. */
create table public.ig_sales_threads (
  id uuid primary key default gen_random_uuid(),
  conversation_id text not null unique check (char_length(conversation_id) <= 200),
  customer_igsid text not null check (char_length(customer_igsid) <= 64),
  customer_username text check (char_length(customer_username) <= 100),
  status text not null default 'bot' check (status in ('bot', 'needs_raed', 'raed_handles')),
  handoff_reason text check (char_length(handoff_reason) <= 300),
  messages jsonb not null default '[]'::jsonb,
  last_message_id text,
  last_message_at timestamptz,
  last_customer_message_at timestamptz,          -- start of Instagram's 24 h reply window
  last_handled_message_id text,                  -- newest customer message a draft was written for
  conversation_updated_at timestamptz,           -- Instagram's updated_time when we last read the thread
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ig_sales_threads_recent_idx on public.ig_sales_threads (last_message_at desc nulls last);
create trigger ig_sales_threads_touch before update on public.ig_sales_threads for each row execute function private.touch_updated_at();

create table public.ig_sales_drafts (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.ig_sales_threads (id) on delete cascade,
  answers_message_ids text[] not null default '{}',
  answers_text text check (char_length(answers_text) <= 4000),
  draft_text text not null check (char_length(draft_text) <= 2000),
  sent_text text check (char_length(sent_text) <= 2000),
  handoff boolean not null default false,
  handoff_reason text check (char_length(handoff_reason) <= 300),
  model text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  status text not null default 'pending' check (status in ('pending', 'sent', 'edited_sent', 'dismissed', 'superseded')),
  sent_message_id text,
  sent_by uuid references auth.users (id) on delete set null,
  error text check (char_length(error) <= 500),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index ig_sales_drafts_thread_idx on public.ig_sales_drafts (thread_id, created_at desc);
create index ig_sales_drafts_pending_idx on public.ig_sales_drafts (thread_id) where status = 'pending';

/** Every Claude call of the sales assistant (counted against the hourly / daily caps, kept for usage). */
create table public.ig_sales_calls (
  id bigint generated always as identity primary key,
  thread_id uuid references public.ig_sales_threads (id) on delete set null,
  model text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  ok boolean,
  created_at timestamptz not null default now()
);
create index ig_sales_calls_created_idx on public.ig_sales_calls (created_at desc);

-- platform admins read; every write goes through the server (service role) after requirePlatformAdmin
alter table public.ig_sales_settings enable row level security;
alter table public.ig_sales_threads enable row level security;
alter table public.ig_sales_drafts enable row level security;
alter table public.ig_sales_calls enable row level security;
create policy "admins read ig sales settings" on public.ig_sales_settings for select to authenticated using ((select public.is_platform_admin()));
create policy "admins read ig sales threads" on public.ig_sales_threads for select to authenticated using ((select public.is_platform_admin()));
create policy "admins read ig sales drafts" on public.ig_sales_drafts for select to authenticated using ((select public.is_platform_admin()));
create policy "admins read ig sales calls" on public.ig_sales_calls for select to authenticated using ((select public.is_platform_admin()));
revoke all on public.ig_sales_settings, public.ig_sales_threads, public.ig_sales_drafts, public.ig_sales_calls from anon, authenticated;
grant select on public.ig_sales_settings, public.ig_sales_threads, public.ig_sales_drafts, public.ig_sales_calls to authenticated;

/**
 * Reserves one Claude call if the hourly and daily caps allow it (day = Tunis calendar day).
 * Returns the call id, or null when a cap is reached. Serialized so two runs can never exceed a cap.
 */
create or replace function public.ig_sales_take_call(p_thread uuid, p_model text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare s public.ig_sales_settings; used_hour int; used_day int; new_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('ig_sales_take_call'));
  select * into s from public.ig_sales_settings where id;
  if not found or not s.enabled then return null; end if;
  select count(*) into used_hour from public.ig_sales_calls where created_at > now() - interval '1 hour';
  select count(*) into used_day from public.ig_sales_calls
    where created_at >= (date_trunc('day', now() at time zone 'Africa/Tunis') at time zone 'Africa/Tunis');
  if used_hour >= s.hourly_cap or used_day >= s.daily_cap then return null; end if;
  insert into public.ig_sales_calls (thread_id, model) values (p_thread, p_model) returning id into new_id;
  return new_id;
end $$;
revoke all on function public.ig_sales_take_call(uuid, text) from public, anon, authenticated;
grant execute on function public.ig_sales_take_call(uuid, text) to service_role;

-- Poller: every 2 minutes, only while the assistant is switched on and the Instagram token is saved.
-- Same worker URL + CRON_SECRET (Vault) as the job worker; the route lives next to /api/cron/jobs.
do $$ begin perform cron.schedule('vayro-ig-sales', '*/2 * * * *', $cron$
  select net.http_post(
    url := replace((select decrypted_secret from vault.decrypted_secrets where name = 'vayro_worker_url'), '/api/cron/jobs', '/api/cron/ig-sales'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'vayro_cron_secret'), 'Content-Type', 'application/json'),
    body := '{}'::jsonb, timeout_milliseconds := 55000)
  where exists (select 1 from public.ig_sales_settings where id and enabled)
    and exists (select 1 from public.integrations where provider = 'instagram_vayro' and merchant_id is null and secret_ciphertext is not null);
$cron$);
exception when others then raise notice 'pg_cron unavailable: %', sqlerrm; end $$;
