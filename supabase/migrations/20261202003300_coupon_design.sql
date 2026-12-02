-- VAYRO · 0033 · Each coupon can have its own Wallet design (like loyalty cards). Empty = use the loyalty card's design.
alter table public.coupons
  add column background_color text check (background_color ~ '^#[0-9A-Fa-f]{6}$'),
  add column foreground_color text check (foreground_color ~ '^#[0-9A-Fa-f]{6}$'),
  add column label_color text check (label_color ~ '^#[0-9A-Fa-f]{6}$'),
  add column accent_color text check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  add column logo_text text check (length(logo_text) <= 40),
  add column logo_path text check (length(logo_path) <= 300 and split_part(logo_path, '/', 1) = merchant_id::text),
  add column strip_path text check (length(strip_path) <= 300 and split_part(strip_path, '/', 1) = merchant_id::text);
grant insert (background_color, foreground_color, label_color, accent_color, logo_text, logo_path, strip_path) on public.coupons to authenticated;
grant update (background_color, foreground_color, label_color, accent_color, logo_text, logo_path, strip_path) on public.coupons to authenticated;
