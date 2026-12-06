-- AI assistant: answers a merchant's Facebook / Instagram messages, books appointments, hands over to a human.

alter table public.integrations drop constraint if exists integrations_provider_check;
alter table public.integrations add constraint integrations_provider_check
  check (provider in ('apple_wallet', 'google_wallet', 'resend', 'sms', 'payment', 'meta', 'anthropic'));

create table public.assistant_settings (
  merchant_id uuid primary key references public.merchants (id) on delete cascade,
  enabled boolean not null default false,
  business_info text not null default '' check (length(business_info) <= 8000),
  tone text not null default '' check (length(tone) <= 500),
  booking_enabled boolean not null default true,
  monthly_reply_cap int not null default 1000 check (monthly_reply_cap between 0 and 100000),
  updated_at timestamptz not null default now()
);
create trigger assistant_settings_touch before update on public.assistant_settings for each row execute function private.touch_updated_at();

/** A connected Facebook page or Instagram professional account. The page token is encrypted by the app. */
create table public.social_channels (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  platform text not null check (platform in ('facebook', 'instagram')),
  external_id text not null,          -- Facebook page id / Instagram account id (the webhook recipient)
  page_id text not null,              -- the Facebook page whose token sends the replies
  name text not null default '',
  username text,
  token_ciphertext text,
  status text not null default 'active' check (status in ('active', 'error', 'disconnected')),
  last_error text,
  connected_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (platform, external_id)
);
create index social_channels_merchant_idx on public.social_channels (merchant_id);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  channel_id uuid not null references public.social_channels (id) on delete cascade,
  platform text not null,
  external_user_id text not null,
  contact_name text,
  customer_id uuid references public.customers (id) on delete set null,
  status text not null default 'bot' check (status in ('bot', 'human', 'closed')),
  handoff_reason text,
  unread int not null default 0,
  last_message_at timestamptz not null default now(),
  last_inbound_at timestamptz,
  created_at timestamptz not null default now(),
  unique (channel_id, external_user_id)
);
create index conversations_merchant_idx on public.conversations (merchant_id, last_message_at desc);

create table public.conversation_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  author text not null check (author in ('customer', 'assistant', 'staff', 'system')),
  body text not null check (length(body) <= 4000),
  external_id text unique,
  created_at timestamptz not null default now()
);
create index conversation_messages_conv_idx on public.conversation_messages (conversation_id, created_at);

create table public.assistant_usage (
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  month date not null,
  replies int not null default 0,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  primary key (merchant_id, month)
);

-- members read; every write goes through the server (service role) after a permission check
alter table public.assistant_settings enable row level security;
alter table public.social_channels enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_messages enable row level security;
alter table public.assistant_usage enable row level security;
create policy "members read assistant settings" on public.assistant_settings for select to authenticated using ((select public.is_merchant_member(merchant_id)) or (select public.is_platform_admin()));
create policy "members read channels" on public.social_channels for select to authenticated using ((select public.is_merchant_member(merchant_id)) or (select public.is_platform_admin()));
create policy "members read conversations" on public.conversations for select to authenticated using ((select public.is_merchant_member(merchant_id)) or (select public.is_platform_admin()));
create policy "members read messages" on public.conversation_messages for select to authenticated using ((select public.is_merchant_member(merchant_id)) or (select public.is_platform_admin()));
create policy "members read usage" on public.assistant_usage for select to authenticated using ((select public.is_merchant_member(merchant_id)) or (select public.is_platform_admin()));

revoke all on public.assistant_settings, public.social_channels, public.conversations, public.conversation_messages, public.assistant_usage from anon, authenticated;
grant select on public.assistant_settings, public.conversations, public.conversation_messages, public.assistant_usage to authenticated;
-- the encrypted page token never leaves the server, not even as ciphertext
grant select (id, merchant_id, platform, external_id, page_id, name, username, status, last_error, created_at) on public.social_channels to authenticated;

/** Counts one assistant reply against the merchant's monthly cap; false when the cap is reached. */
create or replace function public.assistant_take_reply(p_merchant uuid, p_input bigint, p_output bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
declare cap int; m date := date_trunc('month', now() at time zone 'Africa/Tunis')::date; used int;
begin
  select monthly_reply_cap into cap from public.assistant_settings where merchant_id = p_merchant;
  select replies into used from public.assistant_usage where merchant_id = p_merchant and month = m;
  if coalesce(used, 0) >= coalesce(cap, 0) then return false; end if;
  insert into public.assistant_usage (merchant_id, month, replies, input_tokens, output_tokens) values (p_merchant, m, 1, p_input, p_output)
  on conflict (merchant_id, month) do update set replies = assistant_usage.replies + 1,
    input_tokens = assistant_usage.input_tokens + excluded.input_tokens, output_tokens = assistant_usage.output_tokens + excluded.output_tokens;
  return true;
end $$;
revoke all on function public.assistant_take_reply(uuid, bigint, bigint) from public, anon, authenticated;
grant execute on function public.assistant_take_reply(uuid, bigint, bigint) to service_role;
