-- VAYRO · 0038 · Automatic emails (sent by the job worker through Resend when it is connected):
--   welcome email when a customer with an email gets a card · referral reward email · invoice email when a merchant pays.

create or replace function private.queue_welcome_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.customers where id = new.customer_id and email is not null and email_unsubscribed_at is null) then
    -- a few seconds later, so a referral recorded in the same sign-up is included
    perform private.enqueue_job('email.welcome', jsonb_build_object('card_id', new.id), 'welcome:' || new.id::text, interval '10 seconds');
  end if;
  return null;
end $$;
create trigger loyalty_cards_welcome_email after insert on public.loyalty_cards for each row execute function private.queue_welcome_email();

create or replace function private.queue_referral_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    perform private.enqueue_job('email.referral', jsonb_build_object('referral_id', new.id), 'referral:' || new.id::text, interval '5 seconds');
  end if;
  return null;
end $$;
create trigger referrals_reward_email after update of status on public.referrals for each row execute function private.queue_referral_email();

create or replace function private.queue_invoice_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.invoice_id is not null then
    perform private.enqueue_job('email.invoice', jsonb_build_object('payment_id', new.id), 'invoice:' || new.id::text, interval '5 seconds');
  end if;
  return null;
end $$;
create trigger payments_invoice_email after insert on public.payments for each row execute function private.queue_invoice_email();
