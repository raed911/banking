-- VAYRO · 0067 · «جهّز الحساب»: concierge set-up of a newly registered merchant by the platform admin.
-- The admin queues a run (logo, colour hint, Google Maps link, notes). A designer working with plain SQL reads the
-- queued runs, writes the card design + message texts back into the row and marks it designed. The admin then
-- previews, edits and applies it from /admin/ig-sales/setup. Nothing reaches a merchant without the admin's click.
-- Designer guide: docs/concierge-designer.md. Platform-admin only; the app writes with the service role.

/** One set-up of one merchant: the inputs, the logo, the designer's proposal (edited by the admin) and the result. */
create table public.account_setup_runs (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  thread_id uuid references public.ig_sales_threads (id) on delete set null,   -- launched from this sales conversation
  status text not null default 'queued' check (status in ('queued', 'designed', 'applying', 'applied', 'rejected')),
  revision int not null default 1,                  -- +1 each time the admin asks for a new design
  inputs jsonb not null default '{}'::jsonb,        -- business_type, colour_hint, maps_url, review_url, tone, notes
  instruction text check (char_length(instruction) <= 1000),   -- what to change, when the admin asked again («أعد التصميم»)
  logo jsonb not null default '{}'::jsonb,          -- paths in the public brand-assets bucket + size / colour facts
  logo_b64 text check (char_length(logo_b64) <= 1500000),      -- the cleaned logo (PNG, ≤ 512 px) as base64, readable with SQL
  location jsonb not null default '{}'::jsonb,      -- {lat, lng} resolved from the Maps link, or typed by the admin
  design jsonb,                                     -- the proposal (card + messages), see docs/concierge-designer.md
  designed_at timestamptz,
  applied jsonb,                                    -- ids written at apply time (program, link, location, draft) + the design applied
  error text check (char_length(error) <= 500),
  created_by uuid references auth.users (id) on delete set null,
  applied_by uuid references auth.users (id) on delete set null,
  applied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index account_setup_runs_merchant_idx on public.account_setup_runs (merchant_id, created_at desc);
create index account_setup_runs_queue_idx on public.account_setup_runs (created_at) where status = 'queued';
create index account_setup_runs_thread_idx on public.account_setup_runs (thread_id) where thread_id is not null;
create trigger account_setup_runs_touch before update on public.account_setup_runs for each row execute function private.touch_updated_at();

/**
 * Optional images made by the designer for a run (instead of the ones the app derives from the logo):
 * 'stamp' (square, transparent PNG), 'strip' (1125×369) or 'logo' (square). Base64 of a PNG / JPEG / WebP file.
 * The app checks, resizes and copies them into the merchant's storage folder before preview and apply.
 */
create table public.account_setup_assets (
  run_id uuid not null references public.account_setup_runs (id) on delete cascade,
  kind text not null check (kind in ('stamp', 'strip', 'logo')),
  image_b64 text not null check (char_length(image_b64) between 100 and 2800000),
  created_at timestamptz not null default now(),
  primary key (run_id, kind)
);

/** Allowed moves: queued → designed | rejected; designed → queued | applying | rejected; applying → applied | designed; applied → applying | queued; rejected → queued. */
create or replace function private.account_setup_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status and not (
    (old.status = 'queued' and new.status in ('designed', 'rejected'))
    or (old.status = 'designed' and new.status in ('queued', 'applying', 'rejected'))
    or (old.status = 'applying' and new.status in ('applied', 'designed'))
    or (old.status = 'applied' and new.status in ('applying', 'queued'))
    or (old.status = 'rejected' and new.status = 'queued')
  ) then
    raise exception 'account_setup: % → % is not allowed', old.status, new.status using errcode = '23514';
  end if;
  if new.status = 'designed' and old.status = 'queued' then
    if new.design is null or jsonb_typeof(new.design) <> 'object' then
      raise exception 'account_setup: a designed run needs a design object' using errcode = '23514';
    end if;
    new.designed_at := now();
    new.error := null;
  end if;
  if new.merchant_id is distinct from old.merchant_id then
    raise exception 'account_setup: the merchant of a run cannot change' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger account_setup_runs_guard before update on public.account_setup_runs for each row execute function private.account_setup_guard();

alter table public.account_setup_runs enable row level security;
alter table public.account_setup_assets enable row level security;
create policy "admins read account setup runs" on public.account_setup_runs for select to authenticated using ((select public.is_platform_admin()));
revoke all on public.account_setup_runs, public.account_setup_assets from anon, authenticated;
grant select on public.account_setup_runs to authenticated;
