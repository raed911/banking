-- soft radial gradient behind the stamp grid (blends into the card colour, so it also works in Apple Wallet)
alter table public.card_designs add column if not exists background_glow boolean not null default false;
