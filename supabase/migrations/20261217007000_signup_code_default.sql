-- VAYRO · 0070 · fix: the default of ig_sales_threads.signup_code called private.random_code(), which the service role
-- (the poller) may not use: every INSERT of a new conversation failed. The default no longer needs any private function.
-- (Already applied by hand in production; this file records it. Safe to run again.)
alter table public.ig_sales_threads alter column signup_code set default lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
