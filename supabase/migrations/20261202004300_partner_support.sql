-- VAYRO · 0043 · A partner can enter ITS OWN businesses' accounts to set them up (temporary owner access, the business is
-- notified, audited) — same mechanism as VAYRO's support access. Never another partner's or VAYRO's own businesses.
create or replace function public.partner_start_support(p_merchant_id uuid, p_hours int default 8)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.merchants; pname text; owner_role uuid; until timestamptz;
begin
  select * into m from public.merchants where id = p_merchant_id and status <> 'closed';
  if not found or m.partner_id is null or not private.is_partner_member(m.partner_id) then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  select name into pname from public.partners where id = m.partner_id and status = 'active';
  if pname is null then return jsonb_build_object('ok', false, 'error', 'partner_suspended'); end if;
  if p_hours is null or p_hours < 1 or p_hours > 72 then return jsonb_build_object('ok', false, 'error', 'invalid_hours'); end if;
  if exists (select 1 from public.merchant_members where merchant_id = m.id and user_id = auth.uid() and not is_support) then
    update public.profiles set last_merchant_id = m.id where id = auth.uid();
    return jsonb_build_object('ok', true, 'already_member', true);
  end if;
  select id into owner_role from public.roles where merchant_id = m.id and key = 'owner' and is_system;
  until := now() + make_interval(hours => p_hours);
  insert into public.merchant_members (merchant_id, user_id, role_id, status, is_support, support_until, title)
  values (m.id, auth.uid(), owner_role, 'active', true, until, 'Support ' || pname)
  on conflict (merchant_id, user_id) do update set role_id = excluded.role_id, status = 'active', is_support = true, support_until = excluded.support_until;
  update public.profiles set last_merchant_id = m.id where id = auth.uid();
  insert into public.notifications (merchant_id, type, title, body, link)
  values (m.id, 'support.access', pname || ' configure votre compte',
    'Un membre de ' || pname || ' a ouvert votre compte pour vous aider, jusqu''au ' || to_char(until at time zone 'Africa/Tunis', 'DD/MM/YYYY HH24:MI') || '.', '/dashboard');
  perform private.audit(m.id, 'support.started', 'merchant', m.id::text, jsonb_build_object('hours', p_hours, 'until', until, 'by', 'partner', 'partner_id', m.partner_id), 'user');
  return jsonb_build_object('ok', true, 'until', until);
end $$;
revoke all on function public.partner_start_support(uuid, int) from public, anon;
grant execute on function public.partner_start_support(uuid, int) to authenticated;
