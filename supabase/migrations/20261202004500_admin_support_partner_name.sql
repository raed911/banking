-- A partner's business entered by VAYRO support sees its partner's name (white label), never VAYRO's.
create or replace function public.admin_start_support(p_merchant_id uuid, p_hours int default 8)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare owner_role uuid; until timestamptz; mname text; who text;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_hours is null or p_hours < 1 or p_hours > 72 then return jsonb_build_object('ok', false, 'error', 'invalid_hours'); end if;
  select name into mname from public.merchants where id = p_merchant_id and status <> 'closed';
  if mname is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  -- a partner's business never sees VAYRO's name: the access is shown as its partner's
  select coalesce((select p.name from public.merchants m join public.partners p on p.id = m.partner_id where m.id = p_merchant_id), 'VAYRO') into who;
  -- an admin who is a real member of this business keeps their real membership
  if exists (select 1 from public.merchant_members where merchant_id = p_merchant_id and user_id = auth.uid() and not is_support) then
    update public.profiles set last_merchant_id = p_merchant_id where id = auth.uid();
    return jsonb_build_object('ok', true, 'already_member', true);
  end if;
  select id into owner_role from public.roles where merchant_id = p_merchant_id and key = 'owner' and is_system;
  if owner_role is null then return jsonb_build_object('ok', false, 'error', 'no_owner_role'); end if;
  until := now() + make_interval(hours => p_hours);
  insert into public.merchant_members (merchant_id, user_id, role_id, status, is_support, support_until, title)
  values (p_merchant_id, auth.uid(), owner_role, 'active', true, until, 'Support ' || who)
  on conflict (merchant_id, user_id) do update set role_id = excluded.role_id, status = 'active', is_support = true, support_until = excluded.support_until;
  update public.profiles set last_merchant_id = p_merchant_id where id = auth.uid();
  insert into public.notifications (merchant_id, type, title, body, link)
  values (p_merchant_id, 'support.access', 'L''équipe ' || who || ' configure votre compte',
    'Un membre de l''équipe ' || who || ' a ouvert votre compte pour vous aider, jusqu''au ' || to_char(until at time zone 'Africa/Tunis', 'DD/MM/YYYY HH24:MI') || '.', '/dashboard');
  perform private.audit(p_merchant_id, 'support.started', 'merchant', p_merchant_id::text, jsonb_build_object('hours', p_hours, 'until', until), 'admin');
  return jsonb_build_object('ok', true, 'until', until);
end $$;
