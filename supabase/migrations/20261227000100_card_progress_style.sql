-- Card templates: a design can show progress with a drawing (a glass that fills, a pizza completed slice by slice…)
-- instead of the stamp grid. NULL keeps the classic stamps.
alter table public.card_designs
  add column if not exists progress_style text,
  add column if not exists progress_colors jsonb,
  add column if not exists template_id text;
alter table public.card_designs drop constraint if exists card_designs_progress_style_len;
alter table public.card_designs add constraint card_designs_progress_style_len check (progress_style is null or length(progress_style) <= 40);
alter table public.card_designs drop constraint if exists card_designs_template_id_len;
alter table public.card_designs add constraint card_designs_template_id_len check (template_id is null or length(template_id) <= 80);
comment on column public.card_designs.progress_style is 'Progress drawing on the strip (src/lib/card-templates/styles.ts); null = stamp grid';
comment on column public.card_designs.progress_colors is 'Extra colours of the progress drawing: glow, cols[], liquid, foam, bean (6-digit hex only, checked when drawn)';
