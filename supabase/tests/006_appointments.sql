-- Appointments: availability, capacity, booking rules, merchant decisions, stamp on completion, isolation.
do $$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); m1 uuid; m2 uuid; prog uuid; code text; d date; r jsonb; slots jsonb;
  a1 uuid; a2 uuid; tok text; cust uuid; card uuid; n int;
begin
  insert into auth.users (id, email, aud, role, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
    (ua, 'ap-a-' || ua || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now()),
    (ub, 'ap-b-' || ub || '@test.vayro', 'authenticated', 'authenticated', '{}', '{}', now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  m2 := public.create_merchant('Appt B', 'appt-b-' || substr(ub::text, 1, 8));
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  m1 := public.create_merchant('Appt A', 'appt-a-' || substr(ua::text, 1, 8));
  insert into public.loyalty_programs (merchant_id, name, type, status, stamps_required, cooldown_minutes)
  values (m1, 'Carte', 'stamps', 'active', 10, 0) returning id into prog;
  -- every day 09:00-12:00, 1-hour slots on the hour, 1 chair
  insert into public.booking_settings (merchant_id, enabled, program_id, hours, slot_minutes, step_minutes, capacity, min_notice_minutes)
  values (m1, true, prog, '{"0":[["09:00","12:00"]],"1":[["09:00","12:00"]],"2":[["09:00","12:00"]],"3":[["09:00","12:00"]],"4":[["09:00","12:00"]],"5":[["09:00","12:00"]],"6":[["09:00","12:00"]]}', 60, 60, 1, 0)
  returning booking_settings.code into code;

  perform set_config('role', 'postgres', true);
  d := (now() at time zone 'Africa/Tunis')::date + 2;
  slots := public.booking_availability(code, d) -> 'slots';
  assert slots = '["09:00", "10:00", "11:00"]'::jsonb, 'FAIL: availability ' || slots;

  -- note is required; a slot outside opening hours is refused
  r := public.book_appointment(code, d, '09:00', 'Rachida', null, '+21623000001', '  ');
  assert r ->> 'error' = 'note_required', 'FAIL: note required ' || r;
  r := public.book_appointment(code, d, '15:00', 'Rachida', null, '+21623000001', 'Brushing');
  assert r ->> 'error' = 'slot_taken', 'FAIL: outside hours accepted ' || r;

  -- new customer books → pending, gets a loyalty card, merchant notified, slot no longer offered
  r := public.book_appointment(code, d, '09:00', 'Rachida', null, '+21623000001', 'Pack mariée');
  assert (r ->> 'ok')::boolean, 'FAIL: booking ' || r;
  a1 := (r ->> 'appointment_id')::uuid; tok := r ->> 'card_token';
  assert tok is not null, 'FAIL: no card created';
  select customer_id, card_id into cust, card from public.appointments where id = a1;
  assert (select status from public.appointments where id = a1) = 'pending', 'FAIL: not pending';
  assert exists (select 1 from public.notifications where merchant_id = m1 and type = 'appointment.requested'), 'FAIL: merchant not notified';
  assert not (public.booking_availability(code, d) -> 'slots') ? '09:00', 'FAIL: booked slot still offered';
  r := public.book_appointment(code, d, '09:00', 'Autre', null, '+21623000002', 'Ongles');
  assert r ->> 'error' = 'slot_taken', 'FAIL: double booking with capacity 1';

  -- the same customer (by card) can hold at most 2 upcoming appointments
  r := public.book_appointment(code, d, '10:00', null, null, null, 'Manucure', 'fr', tok);
  assert (r ->> 'ok')::boolean, 'FAIL: second booking by card ' || r;
  a2 := (r ->> 'appointment_id')::uuid;
  r := public.book_appointment(code, d, '11:00', null, null, null, 'Pédicure', 'fr', tok);
  assert r ->> 'error' = 'too_many', 'FAIL: third booking accepted ' || r;

  -- merchant: confirm a1 with a longer duration, decline a2
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  r := public.decide_appointment(a1, true);
  assert r ->> 'error' = 'forbidden', 'FAIL: other merchant decided';
  select count(*) into n from public.appointments where merchant_id = m1;
  assert n = 0, 'FAIL: B reads A appointments';
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  r := public.decide_appointment(a1, true, null, 120, 'Prévoyez 2h');
  assert r ->> 'error' = 'slot_taken', 'FAIL: extended over a2 without force ' || r;
  r := public.decide_appointment(a2, false, null, null, 'Complet, désolée');
  assert (select status from public.appointments where id = a2) = 'declined', 'FAIL: decline';
  r := public.decide_appointment(a1, true, null, 120, 'Prévoyez 2h');
  assert (r ->> 'ok')::boolean and (select ends_at - starts_at from public.appointments where id = a1) = interval '2 hours', 'FAIL: confirm with duration ' || r;
  perform set_config('role', 'postgres', true);
  assert exists (select 1 from private.job_queue where kind = 'appointment.notify' and payload ->> 'appointment_id' = a1::text), 'FAIL: no notify job';
  perform set_config('role', 'authenticated', true);

  -- completion adds a stamp and the amount paid
  r := public.complete_appointment(a1, 85000);
  assert (r ->> 'ok')::boolean, 'FAIL: complete ' || r;
  assert (select balance from public.loyalty_cards where id = card) = 1, 'FAIL: stamp on completion';
  assert (select total_spent_millimes from public.customers where id = cust) = 85000, 'FAIL: amount on completion';
  r := public.complete_appointment(a1, 85000);
  assert r ->> 'error' = 'not_editable', 'FAIL: completed twice';

  -- manual appointment + no-show counter; blocked time removes slots
  r := public.create_appointment(m1, cust, ((d + 1) + time '11:00') at time zone 'Africa/Tunis', 60, 'Par téléphone');
  assert (r ->> 'ok')::boolean, 'FAIL: manual ' || r;
  r := public.set_appointment_status((r ->> 'appointment_id')::uuid, 'no_show');
  assert (select no_show_count from public.customers where id = cust) = 1, 'FAIL: no-show count';
  insert into public.time_blocks (merchant_id, starts_at, ends_at, reason) values (m1, ((d + 1) + time '09:00') at time zone 'Africa/Tunis', ((d + 1) + time '10:00') at time zone 'Africa/Tunis', 'Formation');
  perform set_config('role', 'postgres', true);
  slots := public.booking_availability(code, d + 1) -> 'slots';
  assert slots = '["10:00", "11:00"]'::jsonb, 'FAIL: block not applied ' || slots;

  -- customer cancels a confirmed appointment (too late vs allowed)
  r := public.book_appointment(code, d + 1, '10:00', null, null, null, 'Brushing', 'fr', tok);
  a2 := (r ->> 'appointment_id')::uuid;
  update public.appointments set status = 'confirmed' where id = a2;
  r := public.cancel_my_appointment('wrong-token-000000000000', a2);
  assert r ->> 'error' = 'not_found', 'FAIL: cancel with wrong token';
  r := public.cancel_my_appointment(tok, a2);
  assert (r ->> 'ok')::boolean and (select status from public.appointments where id = a2) = 'canceled', 'FAIL: customer cancel ' || r;

  -- clients cannot call the public booking functions directly
  perform set_config('role', 'authenticated', true);
  begin
    perform public.book_appointment(code, d, '11:00', 'x', null, '+21623000009', 'x');
    raise exception 'FAIL: book_appointment callable by clients';
  exception when insufficient_privilege then null; end;
  raise exception 'ALL_TESTS_PASSED';
end $$;
