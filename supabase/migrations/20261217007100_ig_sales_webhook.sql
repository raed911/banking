-- VAYRO's own Instagram: messages now also arrive through a webhook (/api/ig-sales/webhook).
-- last_webhook_at: when Meta last delivered a signed messaging event (shown in the diagnosis).
-- webhook_poll_at: claim taken before a webhook-triggered read, so a burst of events starts one read, not ten.
alter table public.ig_sales_settings
  add column if not exists last_webhook_at timestamptz,
  add column if not exists webhook_poll_at timestamptz;
