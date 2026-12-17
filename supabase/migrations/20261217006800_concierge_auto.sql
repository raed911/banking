-- VAYRO · 0068 · the concierge runs by itself: a personal sign-up link per sales conversation (so the thread ↔ merchant
-- link is certain), the images a prospect sends are kept, runs are queued / applied / followed up by the cron, and the
-- sales assistant's 'auto' mode really sends. Both automations are OFF by default and switched on from /admin/ig-sales.

-- each conversation has its own sign-up link: /s/<signup_code> → registration → the new merchant is linked to the thread
alter table public.ig_sales_threads
  add column signup_code text not null default lower(private.random_code(10)) check (signup_code ~ '^[a-z0-9]{8,16}$'),
  add column merchant_id uuid references public.merchants (id) on delete set null,
  add column merchant_linked_at timestamptz,
  add column media jsonb not null default '[]'::jsonb;      -- images the prospect sent, copied to storage: [{message_id, index, path, at}]
create unique index ig_sales_threads_signup_code_idx on public.ig_sales_threads (signup_code);
create index ig_sales_threads_merchant_idx on public.ig_sales_threads (merchant_id) where merchant_id is not null;

alter table public.ig_sales_settings
  add column concierge_auto boolean not null default false;  -- auto-apply designs of brand-new merchants + follow-up DM + test notification

alter table public.ig_sales_drafts
  add column kind text not null default 'reply' check (kind in ('reply', 'concierge')),
  add column auto_sent boolean not null default false,       -- sent by the cron (mode 'auto' or the concierge), not by a person
  add column auto_attempted_at timestamptz;                  -- an automatic send is tried once per draft, never retried
create index ig_sales_drafts_auto_idx on public.ig_sales_drafts (sent_at desc) where auto_sent;

alter table public.account_setup_runs
  add column source text not null default 'admin' check (source in ('admin', 'auto')),
  add column auto jsonb,                                     -- outcome of the automatic apply: {state: 'applied' | 'manual', reason, at}
  add column test_push jsonb;                                -- the one test notification of the run: {state, card_id, campaign_id, at}
-- the cron queues at most one run per conversation
create unique index account_setup_runs_auto_thread_idx on public.account_setup_runs (thread_id) where source = 'auto';
