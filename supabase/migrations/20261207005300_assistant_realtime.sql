-- Live inbox: members get conversation changes pushed (Realtime applies the tables' RLS: own merchant only).
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'conversations') then
    alter publication supabase_realtime add table public.conversations;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'conversation_messages') then
    alter publication supabase_realtime add table public.conversation_messages;
  end if;
end $$;
