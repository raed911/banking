-- VAYRO · 0074 · «تجهيز الحساب» end to end, without anyone clicking:
--  · the owner's own enrolment link: one random token per run (…/join/<code>?owner=<token>). The card enrolled
--    through it is the owner's card (never "the first card"); the run's one test notification goes to that card;
--  · every picture the prospect sent, small, readable with SQL by the designer (the logo is one of them);
--  · one concierge message per run (the draft points at its run);
--  · «محادثات قديمة»: a reply to copy for a conversation whose 24 h window closed, asked from the model at most once
--    per conversation, never sent by the app (draft kind 'old').
-- Lesson of 0070: nothing here calls a private.* function from a default, a policy or anything the service role evaluates.

alter table public.account_setup_runs
  add column owner_token text check (owner_token ~ '^[A-Za-z0-9_-]{20,64}$'),
  add column owner_card_id uuid references public.loyalty_cards (id) on delete set null,
  add column owner_enrolled_at timestamptz,
  -- [{"at": "<when it was sent>", "b64": "<JPEG or PNG, ≤ 512 px, base64>"}], oldest first, at most 6
  add column photos jsonb not null default '[]'::jsonb check (jsonb_typeof(photos) = 'array' and jsonb_array_length(photos) <= 6);
create unique index account_setup_runs_owner_token_idx on public.account_setup_runs (owner_token) where owner_token is not null;

alter table public.ig_sales_drafts
  add column setup_run_id uuid references public.account_setup_runs (id) on delete set null;
alter table public.ig_sales_drafts drop constraint ig_sales_drafts_kind_check;
alter table public.ig_sales_drafts add constraint ig_sales_drafts_kind_check check (kind in ('reply', 'concierge', 'old'));
create unique index ig_sales_drafts_concierge_run_idx on public.ig_sales_drafts (setup_run_id) where kind = 'concierge';
create unique index ig_sales_drafts_old_idx on public.ig_sales_drafts (thread_id) where kind = 'old';

-- when the copy-only reply was asked from the model (claimed before the call, so it happens at most once)
alter table public.ig_sales_threads add column old_reply_at timestamptz;
