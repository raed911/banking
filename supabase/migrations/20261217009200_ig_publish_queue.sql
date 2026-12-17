-- VAYRO · 0092 · Reels of VAYRO's own Instagram account (vayrocard.company), published by the server on schedule.
-- The owner queues a reel in SQL; its video (and optional cover) are already in the private 'studio' bucket. The
-- 2-minute ig-sales cron publishes it with the «Vayro studio» system token (Integrations 'instagram_vayro', which needs
-- instagram_content_publish): signed URLs (2 h) → Reels container → waits until Instagram has processed it →
-- media_publish → permalink. At most one new reel is started per run and a reel is never published twice. A slot more
-- than 12 h in the past is never published without a fresh decision (status 'failed', "missed slot, reschedule").
-- Platform admins read; writes by the service role (the cron) and SQL only.
--
-- Queue a reel (publish_at with its zone):
--   insert into public.ig_publish_queue (name, video_path, cover_path, caption, publish_at)
--   values ('d6-cafe', 'out/vayro-d6-cafe.mp4', 'out/vayro-d6-cafe-cover.jpg', 'Le texte…', '2026-12-18 19:00 Africa/Tunis');
-- Cancel (while still waiting):
--   update public.ig_publish_queue set status = 'cancelled' where name = 'd6-cafe' and status = 'scheduled';
-- Reschedule (waiting, failed or cancelled; never one that is processing or published):
--   update public.ig_publish_queue set status = 'scheduled', publish_at = '2026-12-19 19:00 Africa/Tunis', attempts = 0,
--     error = null, container_id = null, started_at = null where name = 'd6-cafe' and status in ('scheduled', 'failed', 'cancelled');
-- Follow:
--   select name, status, publish_at, attempts, error, permalink, published_at from public.ig_publish_queue order by publish_at desc;

create table public.ig_publish_queue (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 100),
  -- an object one level under in/ or out/ of the studio bucket (as the admin studio page stores them)
  video_path text not null check (video_path ~ '^(in|out)/[A-Za-z0-9_][A-Za-z0-9_.-]*$' and video_path not like '%..%'),
  cover_path text check (cover_path ~ '^(in|out)/[A-Za-z0-9_][A-Za-z0-9_.-]*$' and cover_path not like '%..%'),
  caption text not null check (char_length(caption) <= 2200),
  publish_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'processing', 'published', 'failed', 'cancelled')),
  container_id text,                 -- Instagram's media container of the current try
  media_id text,                     -- the published post: set once, never published again
  permalink text,
  error text check (char_length(error) <= 500),
  attempts int not null default 0,   -- containers created (a transient refusal puts the reel back in the queue, 3 at most)
  started_at timestamptz,            -- when the current try was claimed by the cron
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- a reel with a post on Instagram stays 'published': it can never be queued (and published) again
  constraint ig_publish_queue_posted_check check (media_id is null or status = 'published')
);
create index ig_publish_queue_active_idx on public.ig_publish_queue (publish_at) where status in ('scheduled', 'processing');
create trigger ig_publish_queue_touch before update on public.ig_publish_queue for each row execute function private.touch_updated_at();

-- platform admins read; nobody else reads or writes (the cron writes with the service role, the owner with SQL)
alter table public.ig_publish_queue enable row level security;
create policy "admins read ig publish queue" on public.ig_publish_queue for select to authenticated using ((select public.is_platform_admin()));
revoke all on public.ig_publish_queue from anon, authenticated;
grant select on public.ig_publish_queue to authenticated;
grant select, insert, update, delete on public.ig_publish_queue to service_role;

-- The ig-sales cron also runs while a reel is due or being published, even with the sales assistant switched off
-- (the poller and the concierge check their own switch; publishing only needs the token). Same job, same command.
do $$ begin perform cron.schedule('vayro-ig-sales', '*/2 * * * *', $cron$
  select net.http_post(
    url := replace((select decrypted_secret from vault.decrypted_secrets where name = 'vayro_worker_url'), '/api/cron/jobs', '/api/cron/ig-sales'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'vayro_cron_secret'), 'Content-Type', 'application/json'),
    body := '{}'::jsonb, timeout_milliseconds := 55000)
  where (exists (select 1 from public.ig_sales_settings where id and enabled)
      or exists (select 1 from public.ig_publish_queue where status = 'processing' or (status = 'scheduled' and publish_at <= now())))
    and exists (select 1 from public.integrations where provider = 'instagram_vayro' and merchant_id is null and secret_ciphertext is not null);
$cron$);
exception when others then raise notice 'pg_cron unavailable: %', sqlerrm; end $$;
