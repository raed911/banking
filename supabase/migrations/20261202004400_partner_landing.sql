-- White label: the partner's own home page on its domain. Empty = default text of the visitor's language.
alter table public.partners
  add column landing_title text check (char_length(landing_title) <= 120),
  add column landing_subtitle text check (char_length(landing_subtitle) <= 400),
  add column landing_points text check (char_length(landing_points) <= 800);
grant update (landing_title, landing_subtitle, landing_points) on public.partners to authenticated;
