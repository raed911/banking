-- VAYRO · 0036 · Support access: a platform admin (MFA session) can enter a merchant's account to set it up for them.
-- It is a temporary owner membership flagged is_support, that expires on its own; the merchant is notified and it is audited.

alter table public.merchant_members
  add column is_support boolean not null default false,
  add column support_until timestamptz,
  add constraint support_needs_expiry check (not is_support or support_until is not null);

-- every permission check ignores an expired support access
create or replace function public.is_merchant_member(mid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.merchant_members m
    join public.merchants t on t.id = m.merchant_id
    where m.merchant_id = mid and m.user_id = (select auth.uid()) and m.status = 'active' and t.status <> 'closed'
      and (m.support_until is null or m.support_until > now())
  );
$$;

create or replace function public.has_merchant_permission(mid uuid, perm text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.merchant_members m
    join public.roles r on r.id = m.role_id
    join public.merchants t on t.id = m.merchant_id
    where m.merchant_id = mid and m.user_id = (select auth.uid()) and m.status = 'active'
      and t.status = 'active'
      and (m.support_until is null or m.support_until > now())
      and ('*' = any (r.permissions) or perm = any (r.permissions))
  );
$$;

create or replace function private.is_merchant_owner(p_merchant uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.merchant_members mm join public.roles r on r.id = mm.role_id
    where mm.merchant_id = p_merchant and mm.user_id = auth.uid() and mm.status = 'active' and r.key = 'owner' and r.is_system
      and (mm.support_until is null or mm.support_until > now())
  );
$$;

-- the merchant's team page lists their own people, not VAYRO support
create or replace function public.merchant_team(p_merchant_id uuid)
returns table (member_id uuid, user_id uuid, email text, full_name text, role_id uuid, role_key text, role_name text, status public.member_status, last_active_at timestamptz, created_at timestamptz, location_ids uuid[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_merchant_member(p_merchant_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  return query
  select m.id, m.user_id, u.email::text, p.full_name, r.id, r.key, r.name, m.status, m.last_active_at, m.created_at, m.location_ids
  from public.merchant_members m join auth.users u on u.id = m.user_id join public.roles r on r.id = m.role_id left join public.profiles p on p.id = m.user_id
  where m.merchant_id = p_merchant_id and not m.is_support order by m.created_at;
end $$;

/** Admin enters a merchant account as its owner for p_hours (1–72). */
create or replace function public.admin_start_support(p_merchant_id uuid, p_hours int default 8)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare owner_role uuid; until timestamptz; mname text;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_hours is null or p_hours < 1 or p_hours > 72 then return jsonb_build_object('ok', false, 'error', 'invalid_hours'); end if;
  select name into mname from public.merchants where id = p_merchant_id and status <> 'closed';
  if mname is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  -- an admin who is a real member of this business keeps their real membership
  if exists (select 1 from public.merchant_members where merchant_id = p_merchant_id and user_id = auth.uid() and not is_support) then
    update public.profiles set last_merchant_id = p_merchant_id where id = auth.uid();
    return jsonb_build_object('ok', true, 'already_member', true);
  end if;
  select id into owner_role from public.roles where merchant_id = p_merchant_id and key = 'owner' and is_system;
  if owner_role is null then return jsonb_build_object('ok', false, 'error', 'no_owner_role'); end if;
  until := now() + make_interval(hours => p_hours);
  insert into public.merchant_members (merchant_id, user_id, role_id, status, is_support, support_until, title)
  values (p_merchant_id, auth.uid(), owner_role, 'active', true, until, 'Support VAYRO')
  on conflict (merchant_id, user_id) do update set role_id = excluded.role_id, status = 'active', is_support = true, support_until = excluded.support_until;
  update public.profiles set last_merchant_id = p_merchant_id where id = auth.uid();
  insert into public.notifications (merchant_id, type, title, body, link)
  values (p_merchant_id, 'support.access', 'L''équipe VAYRO configure votre compte',
    'Un membre de l''équipe VAYRO a ouvert votre compte pour vous aider, jusqu''au ' || to_char(until at time zone 'Africa/Tunis', 'DD/MM/YYYY HH24:MI') || '.', '/dashboard');
  perform private.audit(p_merchant_id, 'support.started', 'merchant', p_merchant_id::text, jsonb_build_object('hours', p_hours, 'until', until), 'admin');
  return jsonb_build_object('ok', true, 'until', until);
end $$;

/** Admin leaves a merchant account (or the access simply expires). */
create or replace function public.admin_end_support(p_merchant_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  delete from public.merchant_members where merchant_id = p_merchant_id and user_id = auth.uid() and is_support;
  if found then perform private.audit(p_merchant_id, 'support.ended', 'merchant', p_merchant_id::text, '{}'::jsonb, 'admin'); end if;
  update public.profiles set last_merchant_id = null where id = auth.uid() and last_merchant_id = p_merchant_id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.admin_start_support(uuid, int), public.admin_end_support(uuid) from public, anon;
grant execute on function public.admin_start_support(uuid, int), public.admin_end_support(uuid) to authenticated;

create or replace function private.run_support_cleanup()
returns int language sql security definer set search_path = '' as $$
  with gone as (delete from public.merchant_members where is_support and support_until <= now() returning merchant_id)
  select count(*)::int from gone;
$$;
do $$ begin perform cron.schedule('vayro-support-cleanup', '17 * * * *', 'select private.run_support_cleanup()');
exception when others then raise notice 'pg_cron not available: %', sqlerrm; end $$;
