-- A merchant's own image (e.g. their logo) used as the stamp instead of a catalogue icon.
alter table public.card_designs
  add column if not exists stamp_image_path text
  check (stamp_image_path is null or char_length(stamp_image_path) <= 300);
