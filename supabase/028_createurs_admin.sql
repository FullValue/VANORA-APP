-- Rubrique « Créateurs » de l'admin : l'histoire et le portrait de chaque parfumeur, ou un nom à masquer.
-- La clé est le nom du créateur tel qu'il s'affiche dans l'app. Même modèle que maison_overrides (009).
-- À exécuter une fois dans l'éditeur SQL de Supabase. Rejouable.
create table if not exists creator_overrides (
  name text primary key,
  bio text,
  photo text,
  hidden boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table creator_overrides enable row level security;
drop policy if exists "lecture publique" on creator_overrides;
drop policy if exists "admin écrit" on creator_overrides;
create policy "lecture publique" on creator_overrides for select using (true);
create policy "admin écrit" on creator_overrides for all using (is_admin()) with check (is_admin());
grant select on creator_overrides to anon, authenticated;
grant insert, update, delete on creator_overrides to authenticated;
