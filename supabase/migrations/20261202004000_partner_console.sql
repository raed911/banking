-- VAYRO · 0040 · Partner console: notices for the partner, admin access with full rights (notified), branding edits.

create table public.partner_notices (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners (id) on delete cascade,
  kind text not null,
  body text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index partner_notices_idx on public.partner_notices (partner_id, created_at desc);
alter table public.partner_notices enable row level security; alter table public.partner_notices force row level security;
grant all on public.partner_notices to service_role;
grant select on public.partner_notices to authenticated;
create policy "partner reads notices" on public.partner_notices for select to authenticated using ((select private.is_partner_member(partner_id)) or (select public.is_platform_admin()));

-- console rights: the partner's members, and VAYRO admins (MFA)
create or replace function private.can_manage_partner(p_partner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_partner_member(p_partner) or public.is_platform_admin();
$$;
grant execute on function private.can_manage_partner(uuid) to authenticated;

drop policy "partner edits its branding" on public.partners;
create policy "partner edits its branding" on public.partners for update to authenticated using ((select private.can_manage_partner(id)) and (status = 'active' or (select public.is_platform_admin())));

/** VAYRO opens a partner's console: the partner is told (at most once an hour) and it is audited. */
create or replace function public.admin_enter_partner(p_partner_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.partner_notices where partner_id = p_partner_id and kind = 'admin_access' and created_at > now() - interval '1 hour') then
    insert into public.partner_notices (partner_id, kind, body) values (p_partner_id, 'admin_access', 'L''équipe VAYRO a ouvert votre espace partenaire.');
    perform private.enqueue_job('email.partner_notice', jsonb_build_object('partner_id', p_partner_id, 'kind', 'admin_access'), null, interval '5 seconds');
  end if;
  perform private.audit(null, 'partner.admin_access', 'partner', p_partner_id::text, '{}'::jsonb, 'admin');
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.admin_enter_partner(uuid) from public, anon;
grant execute on function public.admin_enter_partner(uuid) to authenticated;

-- partner_activate: also callable by VAYRO admins inside the console (same rules, same credit)
create or replace function public.partner_activate(p_merchant_id uuid, p_plan_id uuid, p_sale_millimes bigint default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.merchants; p public.partners; pl public.partner_plans; sale bigint; credit jsonb; aid uuid; pending boolean;
begin
  select * into m from public.merchants where id = p_merchant_id;
  if not found or m.partner_id is null or not private.can_manage_partner(m.partner_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select * into p from public.partners where id = m.partner_id for update;
  if p.status <> 'active' then return jsonb_build_object('ok', false, 'error', 'partner_suspended'); end if;
  select * into pl from public.partner_plans where id = p_plan_id and partner_id = p.id and active;
  if not found then return jsonb_build_object('ok', false, 'error', 'plan_not_found'); end if;
  sale := coalesce(p_sale_millimes, pl.reference_millimes);
  if sale <= 0 or sale > 100000000 then return jsonb_build_object('ok', false, 'error', 'invalid_price'); end if;
  credit := private.partner_credit(p.id);
  if (credit ->> 'overdue_days')::int >= 10 then return jsonb_build_object('ok', false, 'error', 'payment_overdue'); end if;
  if (credit ->> 'used')::bigint + sale > p.credit_limit_millimes then return jsonb_build_object('ok', false, 'error', 'credit_exhausted', 'available', p.credit_limit_millimes - (credit ->> 'used')::bigint); end if;
  pending := sale < pl.reference_millimes;
  insert into public.partner_activations (partner_id, merchant_id, plan_id, months, sale_millimes, reference_millimes, share_millimes, status, note, created_by)
  values (p.id, m.id, pl.id, pl.months, sale, pl.reference_millimes, round(pl.reference_millimes * p.share_percent / 100), case when pending then 'pending_approval' else 'active' end, nullif(trim(coalesce(p_note, '')), ''), auth.uid())
  returning id into aid;
  if pending then
    perform private.audit(m.id, 'partner.price_requested', 'partner_activation', aid::text, jsonb_build_object('sale', sale, 'reference', pl.reference_millimes), 'user');
    return jsonb_build_object('ok', true, 'pending', true, 'id', aid);
  end if;
  perform private.apply_partner_activation(aid);
  perform private.audit(m.id, 'partner.activated', 'partner_activation', aid::text, jsonb_build_object('sale', sale, 'months', pl.months, 'by', 'partner'), 'user');
  if (private.partner_credit(p.id) ->> 'used')::bigint >= p.credit_limit_millimes then perform private.close_partner_statement(p.id, 'credit_used'); end if;
  return jsonb_build_object('ok', true, 'pending', false, 'id', aid);
end $$;

create or replace function public.partner_merchants(p_partner_id uuid)
returns table (merchant_id uuid, name text, slug text, status public.merchant_status, city text, created_at timestamptz, sub_status public.subscription_status, trial_ends_at timestamptz, period_end timestamptz, owner_email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_manage_partner(p_partner_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select m.id, m.name, m.slug, m.status, m.city, m.created_at, s.status, s.trial_ends_at, s.current_period_end,
    (select u.email::text from public.merchant_members mm join public.roles r on r.id = mm.role_id join auth.users u on u.id = mm.user_id
      where mm.merchant_id = m.id and r.key = 'owner' and not mm.is_support order by mm.created_at limit 1)
  from public.merchants m left join public.subscriptions s on s.merchant_id = m.id
  where m.partner_id = p_partner_id order by m.created_at desc;
end $$;

-- price requests and paid statements leave a notice for the partner
create or replace function private.partner_notice_on_decision()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'pending_approval' and new.status in ('active', 'rejected') then
    insert into public.partner_notices (partner_id, kind, body) values (new.partner_id, 'price_' || new.status,
      case when new.status = 'active' then 'Prix spécial accepté : l''activation est faite.' else 'Prix spécial refusé.' end);
  end if;
  return null;
end $$;
create trigger partner_activation_decided after update of status on public.partner_activations for each row execute function private.partner_notice_on_decision();
