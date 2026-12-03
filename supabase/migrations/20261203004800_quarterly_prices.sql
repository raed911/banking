-- VAYRO · 3-month subscription at 297 TND, for VAYRO's own merchants and in every partner's price list.
alter table public.plan_prices drop constraint if exists plan_prices_interval_months_check;
alter table public.plan_prices add constraint plan_prices_interval_months_check check (interval_months in (1, 3, 6, 12));
insert into public.plan_prices (plan_id, period, interval_months, amount_millimes, currency, label, badge)
select p.id, 'quarterly'::public.billing_period, 3, 297000, 'TND', '3 mois', null
from public.plans p where p.key = 'pro'
on conflict (plan_id, period, currency) do update set amount_millimes = excluded.amount_millimes, interval_months = excluded.interval_months, label = excluded.label;

insert into public.partner_plans (partner_id, label, months, reference_millimes)
select pa.id, '3 mois', 3, 297000 from public.partners pa
where not exists (select 1 from public.partner_plans pp where pp.partner_id = pa.id and pp.months = 3);

/** Admin creates a partner with the standard price list (99 / 297 / 499 / 999 TND). */
create or replace function public.admin_create_partner(p_name text, p_slug text, p_domain text default null, p_credit_millimes bigint default 10000000, p_share numeric default 50, p_trial_days int default 7)
returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.partners (name, slug, domain, credit_limit_millimes, share_percent, trial_days)
  values (trim(p_name), lower(trim(p_slug)), nullif(lower(trim(coalesce(p_domain, ''))), ''), p_credit_millimes, p_share, p_trial_days) returning id into pid;
  insert into public.partner_plans (partner_id, label, months, reference_millimes) values
    (pid, '1 mois', 1, 99000), (pid, '3 mois', 3, 297000), (pid, '6 mois', 6, 499000), (pid, '12 mois', 12, 999000);
  perform private.audit(null, 'partner.created', 'partner', pid::text, jsonb_build_object('name', p_name), 'admin');
  return pid;
end $$;
