-- VAYRO · 0069 · مساعد المبيعات, mode 'auto': remember WHEN it was switched on (also when switched with plain SQL),
-- so the drafts that were already waiting are never sent in bulk: only drafts written after the switch go out by themselves.
alter table public.ig_sales_settings add column auto_since timestamptz;

create or replace function private.ig_sales_mode_switch()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.mode = 'auto' and old.mode is distinct from 'auto' then new.auto_since := now(); end if;
  return new;
end $$;
create trigger ig_sales_settings_mode_switch before update on public.ig_sales_settings for each row execute function private.ig_sales_mode_switch();
