-- VAYRO · 0034 · Coupon managers can upload coupon logos / background photos to their merchant's brand folder.
create or replace function private.can_write_brand_asset(object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.merchants m
    where m.id::text = (storage.foldername(object_name))[1]
      and (public.has_merchant_permission(m.id, 'settings.manage') or public.has_merchant_permission(m.id, 'programs.manage') or public.has_merchant_permission(m.id, 'coupons.manage'))
  );
$$;
