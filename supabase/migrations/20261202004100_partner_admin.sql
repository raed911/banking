-- VAYRO · 0041 · Admin: add a person to a partner by email (the server invites them first when they have no account).
create or replace function public.admin_add_partner_member(p_partner_id uuid, p_email text, p_role text default 'owner')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if uid is null then return jsonb_build_object('ok', false, 'error', 'user_not_found'); end if;
  insert into public.partner_members (partner_id, user_id, role) values (p_partner_id, uid, case when p_role = 'staff' then 'staff' else 'owner' end)
  on conflict (partner_id, user_id) do update set role = excluded.role;
  perform private.audit(null, 'partner.member_added', 'partner', p_partner_id::text, jsonb_build_object('email', lower(trim(p_email))), 'admin');
  return jsonb_build_object('ok', true, 'user_id', uid);
end $$;
revoke all on function public.admin_add_partner_member(uuid, text, text) from public, anon;
grant execute on function public.admin_add_partner_member(uuid, text, text) to authenticated;

/** Admin list: each partner with its numbers. */
create or replace function public.admin_partners()
returns table (id uuid, name text, slug text, domain text, status text, merchants bigint, credit jsonb, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select p.id, p.name, p.slug, p.domain, p.status, (select count(*) from public.merchants m where m.partner_id = p.id), private.partner_credit(p.id), p.created_at
  from public.partners p order by p.created_at desc;
end $$;
revoke all on function public.admin_partners() from public, anon;
grant execute on function public.admin_partners() to authenticated;
