-- Each sales rep gets a demo business (their own "merchant account") to show prospects how VAYRO works.

alter table public.merchants add column if not exists is_demo boolean not null default false;
alter table public.sales_reps add column if not exists demo_merchant_id uuid unique references public.merchants(id) on delete set null;

/** The rep's demo business: created on first use (owner = the rep), never expires while the rep is employed. */
create or replace function public.sales_rep_demo()
returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.sales_reps; mid uuid; today date := (now() at time zone 'Africa/Tunis')::date;
begin
  select * into r from public.sales_reps where id = public.my_sales_rep();
  if r.id is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if r.end_date is not null and r.end_date < today then raise exception 'rep_inactive' using errcode = '42501'; end if;
  mid := r.demo_merchant_id;
  if mid is null or not exists (select 1 from public.merchant_members where merchant_id = mid and user_id = auth.uid() and status = 'active') then
    mid := public.create_merchant('Démo ' || r.full_name, 'demo-' || r.code || '-' || substr(md5(random()::text), 1, 5), null, r.phone, null, 'fr');
    update public.merchants set is_demo = true where id = mid;
    update public.sales_reps set demo_merchant_id = mid where id = r.id;
  end if;
  update public.merchants set status = 'active' where id = mid and status <> 'active';
  update public.subscriptions set status = 'trialing', trial_ends_at = '2099-12-31' where merchant_id = mid;
  update public.profiles set last_merchant_id = mid where id = auth.uid();
  return mid;
end $$;
revoke all on function public.sales_rep_demo() from public, anon;
grant execute on function public.sales_rep_demo() to authenticated;

-- a demo business can never be credited to a rep nor earn commissions
create or replace function public.attach_sales_rep(p_merchant_id uuid, p_code text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare rid uuid;
begin
  if not public.is_merchant_member(p_merchant_id) then raise exception 'forbidden' using errcode = '42501'; end if;
  select id into rid from public.sales_reps where code = lower(trim(p_code))
    and (end_date is null or end_date >= (now() at time zone 'Africa/Tunis')::date);
  if rid is null then return false; end if;
  update public.merchants set sales_rep_id = rid
  where id = p_merchant_id and partner_id is null and sales_rep_id is null and not is_demo and created_at > now() - interval '1 day'
    and created_by is distinct from (select user_id from public.sales_reps where id = rid);
  if found then perform private.audit(p_merchant_id, 'sales.attributed', 'merchant', p_merchant_id::text, jsonb_build_object('rep', rid)); end if;
  return found;
end $$;

create or replace function public.admin_set_merchant_sales_rep(p_merchant_id uuid, p_rep uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.merchants set sales_rep_id = p_rep where id = p_merchant_id and partner_id is null and (p_rep is null or not is_demo);
  if not found then raise exception 'not_found'; end if;
  perform private.audit(p_merchant_id, 'sales.attributed', 'merchant', p_merchant_id::text, jsonb_build_object('rep', p_rep), 'admin');
end $$;

-- when a rep leaves, their demo business is suspended (and reopened if the date is removed)
create or replace function private.sales_rep_demo_status() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.demo_merchant_id is not null then
    update public.merchants set status = case when new.end_date is not null and new.end_date < (now() at time zone 'Africa/Tunis')::date then 'suspended' else 'active' end::public.merchant_status
    where id = new.demo_merchant_id;
  end if;
  return new;
end $$;
drop trigger if exists sales_rep_demo_status on public.sales_reps;
create trigger sales_rep_demo_status after update of end_date on public.sales_reps for each row execute function private.sales_rep_demo_status();
