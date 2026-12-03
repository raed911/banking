-- VAYRO · 3-month subscription: new billing period (enum value must be committed before use).
alter type public.billing_period add value if not exists 'quarterly' before 'semiannual';
