-- Admin requests for VAYRO's own Instagram, honoured by the 2-minute cron (instead of a read) and then cleared:
-- connect_requested_at: «ربط الاستقبال» (subscribe the account to the app's webhooks);
-- retry_draft_id: one more try to send that pending draft (same checks as the «إرسال» button).
-- The outcome is written to last_diagnosis.
alter table public.ig_sales_settings
  add column if not exists connect_requested_at timestamptz,
  add column if not exists retry_draft_id uuid;
