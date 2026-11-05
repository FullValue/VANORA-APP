-- Favoris rattachés au compte du client.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 007_protection_abus.sql.

create table favorites (
  user_id uuid not null references auth.users (id) on delete cascade,
  handle text not null check (length(handle) between 1 and 255),
  created_at timestamptz not null default now(),
  primary key (user_id, handle)
);

-- Chaque client ne voit et ne modifie que ses propres favoris
alter table favorites enable row level security;
create policy "client lit ses favoris" on favorites
  for select to authenticated using (user_id = auth.uid());
create policy "client ajoute ses favoris" on favorites
  for insert to authenticated with check (user_id = auth.uid());
create policy "client retire ses favoris" on favorites
  for delete to authenticated using (user_id = auth.uid());

revoke all on favorites from anon;
grant select, insert, delete on favorites to authenticated;
