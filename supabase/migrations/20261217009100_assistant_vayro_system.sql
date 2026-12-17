-- VAYRO · 0091 · Assistant: Instagram channels on VAYRO's system token, and public replies to Instagram comments.
-- While VAYRO's merchant Meta app is not approved, Meta hides from the page token the Instagram conversations of people
-- without a role on the app. Once vayro-bot (system user of the «Vayro studio» app, Integrations 'instagram_vayro') has
-- access to a business's Instagram account, its Instagram channel can go through that system token instead: the poller
-- reads the conversations on the Instagram account itself and the assistant answers there (no page token needed).
-- Set by the platform owner in SQL only (merchants can neither read nor change it), for Instagram channels only:
--   update public.social_channels set token_source = 'vayro_system' where id = '<channel id>';
--   update public.social_channels set token_source = 'page' where id = '<channel id>';   -- back to the page token
-- Comments: the poller also answers the new comments under the posts of the Instagram channels on the system token
-- (short public replies; complaints and anything sensitive are flagged for the team, never answered). OFF by default,
-- and only while the poller itself is on:
--   update public.assistant_poll_settings set comments_enabled = true where id;    -- off: = false
--   select created_at, action, author_username, comment_text, reply_text, reason from public.assistant_comment_replies order by created_at desc limit 50;

alter table public.social_channels
  add column token_source text not null default 'page',
  add column comments_since timestamptz,                         -- set when comments first run for the channel: older comments are never answered
  add column comments_cursor jsonb not null default '{}'::jsonb, -- post id → its comment count when all its comments were last handled
  add column comments_checked_at timestamptz,
  add column comments_error text check (char_length(comments_error) <= 500),
  add column comments_error_at timestamptz,
  add column comments_failures int not null default 0,
  add column comments_backoff_until timestamptz;                 -- Meta refused (limit, block, permission, token): left alone until then
alter table public.social_channels add constraint social_channels_token_source_check
  check (token_source in ('page', 'vayro_system') and (token_source = 'page' or platform = 'instagram'));
-- (the column grant of social_channels is unchanged: merchants read none of these columns and write no column at all)

-- A reconnected or disconnected channel, or one moved to another token, starts afresh: never the messages or comments before.
create or replace function private.social_channels_poll_reset()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.token_ciphertext is distinct from old.token_ciphertext or new.status is distinct from old.status
     or new.token_source is distinct from old.token_source then
    new.poll_since := null; new.poll_cursor := null; new.poll_error := null; new.poll_error_at := null;
    new.poll_failures := 0; new.poll_backoff_until := null;
    new.subscription_status := null; new.subscription_checked_at := null; new.subscribe_attempted_at := null;
    new.comments_since := null; new.comments_cursor := '{}'::jsonb; new.comments_error := null; new.comments_error_at := null;
    new.comments_failures := 0; new.comments_backoff_until := null;
  end if;
  return new;
end $$;

alter table public.assistant_poll_settings
  add column comments_enabled boolean not null default false,
  add column comments_enabled_since timestamptz;  -- set by a trigger when switched on: older comments are never answered

create or replace function private.assistant_poll_switch()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.enabled and not old.enabled then new.enabled_since := now(); end if;
  if new.comments_enabled and not old.comments_enabled then new.comments_enabled_since := now(); end if;
  return new;
end $$;

/** Every Instagram comment the assistant looked at, once: replied, skipped, flagged for the team, or failed. */
create table public.assistant_comment_replies (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.social_channels (id) on delete cascade,
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  comment_id text not null unique,          -- Instagram's comment id: a comment is handled once, ever
  media_id text,
  media_permalink text check (char_length(media_permalink) <= 500),
  author_id text,
  author_username text check (char_length(author_username) <= 100),
  comment_text text not null default '' check (char_length(comment_text) <= 2200),
  comment_at timestamptz,
  action text not null check (action in ('replied', 'skipped', 'flagged', 'failed')),
  reply_text text check (char_length(reply_text) <= 1000),
  reply_id text,                            -- Instagram's id of the posted reply
  reason text check (char_length(reason) <= 500),
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index assistant_comment_replies_channel_idx on public.assistant_comment_replies (channel_id, created_at desc);
create index assistant_comment_replies_merchant_idx on public.assistant_comment_replies (merchant_id, created_at desc);
create trigger assistant_comment_replies_touch before update on public.assistant_comment_replies for each row execute function private.touch_updated_at();

-- members and platform admins read; every write goes through the server (service role)
alter table public.assistant_comment_replies enable row level security;
create policy "members read comment replies" on public.assistant_comment_replies for select to authenticated
  using ((select public.is_merchant_member(merchant_id)) or (select public.is_platform_admin()));
revoke all on public.assistant_comment_replies from anon, authenticated;
grant select on public.assistant_comment_replies to authenticated;
grant select, insert, update, delete on public.assistant_comment_replies to service_role;
