-- «تشخيص» of VAYRO's own Instagram connection, readable and requestable without opening the admin page.
-- diagnose_requested_at: set it (e.g. by SQL) and the next 2-minute cron run makes the diagnosis instead of a read.
-- last_diagnosis: the report as plain text (Meta's answers; never a token or the app secret).
alter table public.ig_sales_settings
  add column if not exists diagnose_requested_at timestamptz,
  add column if not exists last_diagnosis text,
  add column if not exists last_diagnosis_at timestamptz;
