-- VAYRO · 0058 · Seasonal themes for loyalty cards (New Year, Ramadan, Eid, Valentine's Day, summer).
-- For [season_starts, season_ends] (Tunisia dates, both included) every pass of the program takes the theme's colours
-- and banner, then reverts automatically. season_state = theme last pushed to the passes (null = merchant's own design).
alter table public.card_designs
  add column season_theme text check (season_theme in ('newyear', 'ramadan', 'eid', 'valentine', 'summer')),
  add column season_starts date,
  add column season_ends date,
  add column season_message text check (length(season_message) <= 200),
  add column season_state text,
  add constraint card_designs_season_period check (season_theme is null or (season_starts is not null and season_ends is not null and season_starts <= season_ends and season_ends - season_starts <= 92));

-- Hourly: when a period starts or ends, re-publish that merchant's passes (one deduplicated job per merchant).
create or replace function private.run_card_seasons()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Africa/Tunis')::date;
  d record;
  n integer := 0;
begin
  for d in
    select program_id, merchant_id, case when season_theme is not null and today between season_starts and season_ends then season_theme end as wanted
    from public.card_designs
    where season_state is distinct from (case when season_theme is not null and today between season_starts and season_ends then season_theme end)
  loop
    update public.card_designs set season_state = d.wanted where program_id = d.program_id;
    perform private.enqueue_job('wallet.refresh_merchant', jsonb_build_object('merchant_id', d.merchant_id, 'reason', 'season'),
      'merchant:' || d.merchant_id::text, interval '5 seconds');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.run_card_seasons() from public;

do $$ begin perform cron.schedule('vayro-card-seasons', '3 * * * *', 'select private.run_card_seasons()');
exception when others then raise notice 'pg_cron unavailable: %', sqlerrm; end $$;
