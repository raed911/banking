-- VAYRO · 0027 · Appointments (phase 1).
-- One calendar per merchant with a capacity (chairs), opening hours, default duration.
-- Customers request a slot with a free-text note; the merchant confirms (optionally changing time/duration) or declines.
-- Completing an appointment adds a stamp (and the amount paid) to the customer's card.

create type public.appointment_status as enum ('pending', 'confirmed', 'declined', 'canceled', 'completed', 'no_show');

create table public.booking_settings (
  merchant_id uuid primary key references public.merchants (id) on delete cascade,
  enabled boolean not null default false,
  code text not null unique default lower(private.random_code(8)),
  program_id uuid references public.loyalty_programs (id) on delete set null,
  -- {"0":[], "1":[["09:00","13:00"],["14:00","19:00"]], …}  keys = day of week (0 = Sunday), local merchant time
  hours jsonb not null default '{"0":[],"1":[["09:00","19:00"]],"2":[["09:00","19:00"]],"3":[["09:00","19:00"]],"4":[["09:00","19:00"]],"5":[["09:00","19:00"]],"6":[["09:00","19:00"]]}',
  slot_minutes int not null default 60 check (slot_minutes between 10 and 600),
  step_minutes int not null default 30 check (step_minutes between 5 and 240),
  capacity int not null default 1 check (capacity between 1 and 50),
  min_notice_minutes int not null default 120 check (min_notice_minutes between 0 and 10080),
  max_days_ahead int not null default 30 check (max_days_ahead between 1 and 365),
  cancel_limit_minutes int not null default 180 check (cancel_limit_minutes between 0 and 10080),
  packs text[] not null default '{}' check (cardinality(packs) <= 20),
  welcome_text text check (length(welcome_text) <= 300),
  updated_at timestamptz not null default now()
);
create trigger booking_settings_touch before update on public.booking_settings for each row execute function private.touch_updated_at();

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  card_id uuid references public.loyalty_cards (id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.appointment_status not null default 'pending',
  note text check (length(note) <= 500),            -- what the customer wants (free text)
  merchant_note text check (length(merchant_note) <= 300), -- reply from the merchant
  source text not null default 'online' check (source in ('online', 'manual')),
  amount_millimes bigint check (amount_millimes >= 0),
  canceled_by text check (canceled_by in ('customer', 'merchant')),
  decided_at timestamptz,
  completed_at timestamptz,
  reminded_day_at timestamptz,
  reminded_hour_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create trigger appointments_touch before update on public.appointments for each row execute function private.touch_updated_at();
create index appointments_merchant_time_idx on public.appointments (merchant_id, starts_at);
create index appointments_customer_idx on public.appointments (customer_id, starts_at desc);
create index appointments_pending_idx on public.appointments (merchant_id) where status = 'pending';

create table public.time_blocks (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text check (length(reason) <= 120),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index time_blocks_merchant_time_idx on public.time_blocks (merchant_id, starts_at);

alter table public.customers add column no_show_count int not null default 0;

-- ───────── RLS ─────────
alter table public.booking_settings enable row level security;  alter table public.booking_settings force row level security;
alter table public.appointments enable row level security;      alter table public.appointments force row level security;
alter table public.time_blocks enable row level security;       alter table public.time_blocks force row level security;
grant all on public.booking_settings, public.appointments, public.time_blocks to service_role;

grant select on public.booking_settings to authenticated;
grant insert (merchant_id, enabled, program_id, hours, slot_minutes, step_minutes, capacity, min_notice_minutes, max_days_ahead, cancel_limit_minutes, packs, welcome_text) on public.booking_settings to authenticated;
grant update (enabled, program_id, hours, slot_minutes, step_minutes, capacity, min_notice_minutes, max_days_ahead, cancel_limit_minutes, packs, welcome_text) on public.booking_settings to authenticated;
create policy "members read booking settings" on public.booking_settings for select to authenticated using ((select public.is_merchant_member(merchant_id)));
create policy "settings managers insert booking" on public.booking_settings for insert to authenticated with check (
  (select public.has_merchant_permission(merchant_id, 'settings.manage'))
  and (program_id is null or exists (select 1 from public.loyalty_programs p where p.id = program_id and p.merchant_id = booking_settings.merchant_id)));
create policy "settings managers update booking" on public.booking_settings for update to authenticated
  using ((select public.has_merchant_permission(merchant_id, 'settings.manage')))
  with check (program_id is null or exists (select 1 from public.loyalty_programs p where p.id = program_id and p.merchant_id = booking_settings.merchant_id));

grant select on public.appointments to authenticated; -- writes go through the functions below
create policy "staff read appointments" on public.appointments for select to authenticated using (
  (select public.has_merchant_permission(merchant_id, 'cards.earn')) or (select public.has_merchant_permission(merchant_id, 'customers.view')));

grant select, delete on public.time_blocks to authenticated;
grant insert (merchant_id, starts_at, ends_at, reason, created_by) on public.time_blocks to authenticated;
create policy "staff read blocks" on public.time_blocks for select to authenticated using ((select public.has_merchant_permission(merchant_id, 'cards.earn')));
create policy "staff add blocks" on public.time_blocks for insert to authenticated with check ((select public.has_merchant_permission(merchant_id, 'cards.earn')));
create policy "staff delete blocks" on public.time_blocks for delete to authenticated using ((select public.has_merchant_permission(merchant_id, 'cards.earn')));

-- ───────── availability helpers ─────────
create or replace function private.appt_slot_free(p_merchant uuid, p_start timestamptz, p_end timestamptz, p_capacity int, p_exclude uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.time_blocks b where b.merchant_id = p_merchant and b.starts_at < p_end and b.ends_at > p_start)
    and (select count(*) from public.appointments a
         where a.merchant_id = p_merchant and a.status in ('pending', 'confirmed') and a.starts_at < p_end and a.ends_at > p_start
           and a.id is distinct from p_exclude) < p_capacity;
$$;

/** Minutes since local midnight for "HH:MI" ("24:00" allowed as end of day). */
create or replace function private.hhmi_minutes(p text)
returns int language sql immutable set search_path = '' as $$
  select split_part(p, ':', 1)::int * 60 + split_part(p, ':', 2)::int;
$$;

create or replace function private.appt_in_hours(p_hours jsonb, p_tz text, p_start timestamptz, p_end timestamptz)
returns boolean language plpgsql stable set search_path = '' as $$
declare ls timestamp := p_start at time zone p_tz; le timestamp := p_end at time zone p_tz; sm int; em int; iv jsonb;
begin
  sm := extract(hour from ls)::int * 60 + extract(minute from ls)::int;
  em := sm + (extract(epoch from (le - ls)) / 60)::int;
  for iv in select * from jsonb_array_elements(coalesce(p_hours -> extract(dow from ls)::int::text, '[]')) loop
    if sm >= private.hhmi_minutes(iv ->> 0) and em <= private.hhmi_minutes(iv ->> 1) then return true; end if;
  end loop;
  return false;
end $$;

/** Free start times ("HH:MI", merchant local time) for one day of the public booking page. */
create or replace function public.booking_availability(p_code text, p_day date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.booking_settings; tz text; iv jsonb; m int; close_m int; st timestamptz; slots text[] := '{}'; today date;
begin
  select * into s from public.booking_settings where code = lower(p_code);
  if not found or not s.enabled or not private.merchant_is_entitled(s.merchant_id) then return jsonb_build_object('ok', false, 'error', 'unavailable'); end if;
  select timezone into tz from public.merchants where id = s.merchant_id and status = 'active';
  if tz is null then return jsonb_build_object('ok', false, 'error', 'unavailable'); end if;
  today := (now() at time zone tz)::date;
  if p_day < today or p_day > today + s.max_days_ahead then return jsonb_build_object('ok', true, 'slots', '[]'::jsonb); end if;
  for iv in select * from jsonb_array_elements(coalesce(s.hours -> extract(dow from p_day)::int::text, '[]')) loop
    m := private.hhmi_minutes(iv ->> 0);
    close_m := private.hhmi_minutes(iv ->> 1);
    while m + s.slot_minutes <= close_m loop
      st := (p_day + make_interval(mins => m)) at time zone tz;
      if st >= now() + make_interval(mins => s.min_notice_minutes)
         and private.appt_slot_free(s.merchant_id, st, st + make_interval(mins => s.slot_minutes), s.capacity) then
        slots := array_append(slots, lpad((m / 60)::text, 2, '0') || ':' || lpad((m % 60)::text, 2, '0'));
      end if;
      m := m + s.step_minutes;
    end loop;
  end loop;
  return jsonb_build_object('ok', true, 'slots', to_jsonb(slots));
end $$;

-- ───────── customer side (called by the server with the service role) ─────────
create or replace function public.book_appointment(
  p_code text, p_day date, p_time text, p_first_name text, p_last_name text, p_phone text, p_note text,
  p_locale text default 'fr', p_card_token text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.booking_settings; tz text; st timestamptz; en timestamptz;
  cust public.customers; card public.loyalty_cards; prog public.loyalty_programs; appt_id uuid;
begin
  select * into s from public.booking_settings where code = lower(p_code) for update; -- serialises bookings per merchant
  if not found or not s.enabled or not private.merchant_is_entitled(s.merchant_id) then return jsonb_build_object('ok', false, 'error', 'unavailable'); end if;
  select timezone into tz from public.merchants where id = s.merchant_id and status = 'active';
  if tz is null then return jsonb_build_object('ok', false, 'error', 'unavailable'); end if;
  if coalesce(trim(p_note), '') = '' then return jsonb_build_object('ok', false, 'error', 'note_required'); end if;
  if p_time !~ '^\d{2}:\d{2}$' then return jsonb_build_object('ok', false, 'error', 'slot_taken'); end if;
  st := (p_day + make_interval(mins => private.hhmi_minutes(p_time))) at time zone tz;
  en := st + make_interval(mins => s.slot_minutes);
  if st < now() + make_interval(mins => s.min_notice_minutes) or p_day > (now() at time zone tz)::date + s.max_days_ahead
     or not private.appt_in_hours(s.hours, tz, st, en) or not private.appt_slot_free(s.merchant_id, st, en, s.capacity) then
    return jsonb_build_object('ok', false, 'error', 'slot_taken');
  end if;

  if p_card_token is not null then
    select * into card from public.loyalty_cards where public_token = p_card_token and merchant_id = s.merchant_id and status = 'active';
    if found then select * into cust from public.customers where id = card.customer_id and deleted_at is null; end if;
  end if;
  if cust.id is null then
    if p_phone is null then return jsonb_build_object('ok', false, 'error', 'phone_required'); end if;
    select * into cust from public.customers where merchant_id = s.merchant_id and phone = p_phone and deleted_at is null limit 1;
    if not found then
      if coalesce(trim(p_first_name), '') = '' then return jsonb_build_object('ok', false, 'error', 'name_required'); end if;
      insert into public.customers (merchant_id, first_name, last_name, phone, locale, source)
      values (s.merchant_id, trim(p_first_name), nullif(trim(p_last_name), ''), p_phone, coalesce(p_locale, 'fr'), 'enrollment')
      returning * into cust;
    end if;
  end if;

  if (select count(*) from public.appointments where customer_id = cust.id and status in ('pending', 'confirmed') and starts_at > now()) >= 2 then
    return jsonb_build_object('ok', false, 'error', 'too_many');
  end if;

  -- every booking customer gets (or keeps) a loyalty card of the booking program
  if card.id is null and s.program_id is not null then
    select * into prog from public.loyalty_programs where id = s.program_id and status = 'active';
    if found then
      select * into card from public.loyalty_cards where customer_id = cust.id and program_id = prog.id;
      if not found then
        insert into public.loyalty_cards (merchant_id, program_id, customer_id) values (s.merchant_id, prog.id, cust.id) returning * into card;
        if prog.welcome_bonus > 0 then
          perform private.apply_tx(card.id, 'earn', prog.welcome_bonus, 'welcome:' || card.id::text, null, null, 'enrollment', null, 'Bonus de bienvenue', null, null, false);
        end if;
      end if;
    end if;
  end if;

  insert into public.appointments (merchant_id, customer_id, card_id, starts_at, ends_at, status, note, source)
  values (s.merchant_id, cust.id, card.id, st, en, 'pending', left(trim(p_note), 500), 'online') returning id into appt_id;

  insert into public.notifications (merchant_id, type, title, body, link)
  values (s.merchant_id, 'appointment.requested', 'Nouvelle demande de rendez-vous',
    cust.first_name || ' · ' || to_char(st at time zone tz, 'DD/MM HH24:MI') || ' · ' || left(trim(p_note), 120)
      || case when cust.no_show_count >= 2 then ' ⚠️ ' || cust.no_show_count || ' absences' else '' end,
    '/dashboard/appointments');

  if card.id is not null then perform private.enqueue_job('wallet.update', jsonb_build_object('card_id', card.id), 'card:' || card.id::text, interval '2 seconds'); end if;
  return jsonb_build_object('ok', true, 'appointment_id', appt_id, 'card_token', card.public_token, 'starts_at', st);
end $$;

create or replace function public.cancel_my_appointment(p_card_token text, p_appointment_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare card public.loyalty_cards; a public.appointments; lim int; tz text; who text;
begin
  select * into card from public.loyalty_cards where public_token = p_card_token;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into a from public.appointments where id = p_appointment_id and customer_id = card.customer_id for update;
  if not found or a.status not in ('pending', 'confirmed') then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select cancel_limit_minutes into lim from public.booking_settings where merchant_id = a.merchant_id;
  if a.status = 'confirmed' and a.starts_at < now() + make_interval(mins => coalesce(lim, 180)) then return jsonb_build_object('ok', false, 'error', 'too_late'); end if;
  update public.appointments set status = 'canceled', canceled_by = 'customer' where id = a.id;
  select timezone into tz from public.merchants where id = a.merchant_id;
  select first_name into who from public.customers where id = a.customer_id;
  insert into public.notifications (merchant_id, type, title, body, link)
  values (a.merchant_id, 'appointment.canceled', 'Rendez-vous annulé par le client', who || ' · ' || to_char(a.starts_at at time zone tz, 'DD/MM HH24:MI'), '/dashboard/appointments');
  if a.card_id is not null then perform private.enqueue_job('wallet.update', jsonb_build_object('card_id', a.card_id), 'card:' || a.card_id::text, interval '2 seconds'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- ───────── merchant side ─────────
create or replace function public.decide_appointment(
  p_id uuid, p_confirm boolean, p_starts_at timestamptz default null, p_minutes int default null, p_message text default null, p_force boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.appointments; s public.booking_settings; st timestamptz; en timestamptz;
begin
  select * into a from public.appointments where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not public.has_merchant_permission(a.merchant_id, 'cards.earn') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if a.status not in ('pending', 'confirmed') then return jsonb_build_object('ok', false, 'error', 'not_editable'); end if;
  if not p_confirm then
    update public.appointments set status = 'declined', merchant_note = nullif(left(trim(p_message), 300), ''), decided_at = now() where id = a.id;
    perform private.enqueue_job('appointment.notify', jsonb_build_object('appointment_id', a.id, 'event', 'declined'));
    return jsonb_build_object('ok', true, 'status', 'declined');
  end if;
  select * into s from public.booking_settings where merchant_id = a.merchant_id;
  st := coalesce(p_starts_at, a.starts_at);
  en := st + make_interval(mins => coalesce(p_minutes, (extract(epoch from a.ends_at - a.starts_at) / 60)::int));
  if p_minutes is not null and (p_minutes < 5 or p_minutes > 720) then return jsonb_build_object('ok', false, 'error', 'invalid_duration'); end if;
  if not p_force and (st <> a.starts_at or en <> a.ends_at) and not private.appt_slot_free(a.merchant_id, st, en, coalesce(s.capacity, 1), a.id) then
    return jsonb_build_object('ok', false, 'error', 'slot_taken');
  end if;
  update public.appointments set status = 'confirmed', starts_at = st, ends_at = en, decided_at = now(),
    merchant_note = coalesce(nullif(left(trim(p_message), 300), ''), merchant_note),
    reminded_day_at = case when st <> a.starts_at then null else reminded_day_at end,
    reminded_hour_at = case when st <> a.starts_at then null else reminded_hour_at end
  where id = a.id;
  perform private.enqueue_job('appointment.notify', jsonb_build_object('appointment_id', a.id, 'event', 'confirmed'));
  return jsonb_build_object('ok', true, 'status', 'confirmed');
end $$;

create or replace function public.create_appointment(
  p_merchant_id uuid, p_customer_id uuid, p_starts_at timestamptz, p_minutes int, p_note text default null, p_force boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.booking_settings; en timestamptz; card_id uuid; appt_id uuid;
begin
  if not public.has_merchant_permission(p_merchant_id, 'cards.earn') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if not exists (select 1 from public.customers where id = p_customer_id and merchant_id = p_merchant_id and deleted_at is null) then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if p_minutes is null or p_minutes < 5 or p_minutes > 720 then return jsonb_build_object('ok', false, 'error', 'invalid_duration'); end if;
  select * into s from public.booking_settings where merchant_id = p_merchant_id;
  en := p_starts_at + make_interval(mins => p_minutes);
  if not p_force and not private.appt_slot_free(p_merchant_id, p_starts_at, en, coalesce(s.capacity, 1)) then return jsonb_build_object('ok', false, 'error', 'slot_taken'); end if;
  select k.id into card_id from public.loyalty_cards k where k.customer_id = p_customer_id and k.status = 'active'
  order by (k.program_id = s.program_id) desc nulls last, k.created_at limit 1;
  insert into public.appointments (merchant_id, customer_id, card_id, starts_at, ends_at, status, note, source, decided_at, created_by)
  values (p_merchant_id, p_customer_id, card_id, p_starts_at, en, 'confirmed', nullif(left(trim(p_note), 500), ''), 'manual', now(), auth.uid()) returning id into appt_id;
  perform private.enqueue_job('appointment.notify', jsonb_build_object('appointment_id', appt_id, 'event', 'confirmed'));
  return jsonb_build_object('ok', true, 'appointment_id', appt_id);
end $$;

create or replace function public.complete_appointment(p_id uuid, p_amount_millimes bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.appointments; r jsonb;
begin
  select * into a from public.appointments where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not public.has_merchant_permission(a.merchant_id, 'cards.earn') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if a.status not in ('confirmed', 'pending') then return jsonb_build_object('ok', false, 'error', 'not_editable'); end if;
  if p_amount_millimes is not null and (p_amount_millimes < 0 or p_amount_millimes > 1000000000) then return jsonb_build_object('ok', false, 'error', 'invalid_amount'); end if;
  update public.appointments set status = 'completed', completed_at = now(), amount_millimes = nullif(p_amount_millimes, 0) where id = a.id;
  if a.card_id is not null then
    r := private.apply_tx(a.card_id, 'earn', 1, 'appointment:' || a.id::text, auth.uid(), null, 'dashboard', nullif(p_amount_millimes, 0), 'Rendez-vous', null, null, false);
  end if;
  return jsonb_build_object('ok', true, 'stamp', r);
end $$;

create or replace function public.set_appointment_status(p_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.appointments;
begin
  if p_status not in ('no_show', 'canceled') then return jsonb_build_object('ok', false, 'error', 'invalid_status'); end if;
  select * into a from public.appointments where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if not public.has_merchant_permission(a.merchant_id, 'cards.earn') then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  if a.status not in ('pending', 'confirmed') then return jsonb_build_object('ok', false, 'error', 'not_editable'); end if;
  if p_status = 'no_show' then
    update public.appointments set status = 'no_show' where id = a.id;
    update public.customers set no_show_count = no_show_count + 1 where id = a.customer_id;
  else
    update public.appointments set status = 'canceled', canceled_by = 'merchant' where id = a.id;
    perform private.enqueue_job('appointment.notify', jsonb_build_object('appointment_id', a.id, 'event', 'canceled'));
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ───────── reminders (cron every 10 minutes) ─────────
create or replace function private.run_appointment_reminders()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; d int := 0; h int := 0;
begin
  for r in update public.appointments set reminded_day_at = now()
           where status = 'confirmed' and reminded_day_at is null and starts_at > now() + interval '3 hours' and starts_at <= now() + interval '24 hours'
           returning id loop
    perform private.enqueue_job('appointment.notify', jsonb_build_object('appointment_id', r.id, 'event', 'reminder_day')); d := d + 1;
  end loop;
  for r in update public.appointments set reminded_hour_at = now()
           where status = 'confirmed' and reminded_hour_at is null and starts_at > now() and starts_at <= now() + interval '2 hours'
           returning id loop
    perform private.enqueue_job('appointment.notify', jsonb_build_object('appointment_id', r.id, 'event', 'reminder_hour')); h := h + 1;
  end loop;
  return jsonb_build_object('day', d, 'hour', h);
end $$;
do $$ begin perform cron.schedule('vayro-appointment-reminders', '*/10 * * * *', 'select private.run_appointment_reminders()');
exception when others then raise notice 'pg_cron not available: %', sqlerrm; end $$;

-- grants: public booking functions are server-only; merchant functions check permissions themselves
revoke all on function public.booking_availability(text, date), public.book_appointment(text, date, text, text, text, text, text, text, text),
  public.cancel_my_appointment(text, uuid) from public, anon, authenticated;
grant execute on function public.booking_availability(text, date), public.book_appointment(text, date, text, text, text, text, text, text, text),
  public.cancel_my_appointment(text, uuid) to service_role;
revoke all on function public.decide_appointment(uuid, boolean, timestamptz, int, text, boolean), public.create_appointment(uuid, uuid, timestamptz, int, text, boolean),
  public.complete_appointment(uuid, bigint), public.set_appointment_status(uuid, text) from public, anon;
grant execute on function public.decide_appointment(uuid, boolean, timestamptz, int, text, boolean), public.create_appointment(uuid, uuid, timestamptz, int, text, boolean),
  public.complete_appointment(uuid, bigint), public.set_appointment_status(uuid, text) to authenticated;
