-- VAYRO · 0094 · Comment replies on VAYRO's own Instagram posts (vayrocard.company), by the 2-minute ig-sales cron.
-- Each new comment (7 days at most, not ours, not already answered by us) is stored once, then answered a few minutes
-- later: a short public reply and, when the person shows interest, one private message (Instagram's private reply).
-- Complaints and anything sensitive or unclear are left for Raed (status 'needs_raed'), nothing is sent.
-- Switch: ig_sales_settings.comments_enabled (off by default; a refusal from Instagram switches it off by itself).
-- Platform admins read; writes by the service role (the cron) and SQL only.
--
-- Follow:
--   select commented_at, username, text, status, public_reply, private_reply, reason, error from public.ig_comment_replies order by commented_at desc;
-- Switch on / off:
--   update public.ig_sales_settings set comments_enabled = true where id;

create table public.ig_comment_replies (
  comment_id text primary key,
  media_id text not null,
  media_caption text,
  media_permalink text,
  username text,
  from_id text,
  text text not null,
  commented_at timestamptz not null,
  due_at timestamptz not null,                -- answered from then on (a few minutes after the comment)
  status text not null default 'new' check (status in ('new', 'working', 'replied', 'skipped', 'needs_raed', 'failed')),
  public_reply text,
  public_reply_id text,
  private_reply text,
  private_message_id text,
  reason text,
  error text,
  model text,
  decided_at timestamptz,
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ig_comment_replies_due on public.ig_comment_replies (status, due_at);
create index ig_comment_replies_replied on public.ig_comment_replies (replied_at desc) where status = 'replied';

create or replace function public.ig_comment_replies_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger ig_comment_replies_touch before update on public.ig_comment_replies for each row execute function public.ig_comment_replies_touch();

alter table public.ig_comment_replies enable row level security;
create policy ig_comment_replies_admin_read on public.ig_comment_replies for select to authenticated using ((select public.is_platform_admin()));

alter table public.ig_sales_settings
  add column comments_enabled boolean not null default false,
  add column comments_hourly_cap int not null default 6 check (comments_hourly_cap between 0 and 30),
  add column comments_last_polled_at timestamptz,
  add column comments_last_error text;
