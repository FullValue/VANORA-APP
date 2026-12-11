-- Carte « Des créateurs singuliers » dans le carrousel d'accueil, juste après « Hype du moment ».
-- Elle ouvre la page des créateurs de l'app : sa destination est { "page": "createurs" } au lieu de filtres Boutique.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 021_carrousel_accueil.sql. Sans effet si la carte existe déjà.
do $$
declare
  place int;
begin
  if exists (select 1 from home_cards where target ->> 'page' = 'createurs') then
    return;
  end if;
  -- Après « Hype du moment » si elle existe, sinon à la fin
  select position + 1 into place from home_cards where name = 'Hype du moment' order by position limit 1;
  if place is null then
    select coalesce(max(position), -1) + 1 into place from home_cards;
  end if;
  update home_cards set position = position + 1 where position >= place;
  insert into home_cards (name, title, image, position, target)
  values (
    'Créateurs',
    'Des créateurs singuliers',
    'https://cdn.shopify.com/s/files/1/0965/7149/0650/files/444D255F-C6B9-4723-89C9-2C911F29D2C1.webp?v=1785435802&width=900',
    place,
    '{"page": "createurs"}'::jsonb
  );
end $$;
