-- Carrousel d'accueil : cartes administrables, chacune ouvre la Boutique avec ses filtres.
-- Les six cartes de départ reprennent les vraies collections Shopify de Vanora et leurs photos.
create table if not exists home_cards (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  title text not null,
  subtitle text,
  image text,
  -- haut-gauche, haut-centre, bas-gauche, bas-centre, centre
  text_position text not null default 'bas-gauche',
  text_color text not null default '#ffffff',
  -- 0 à 100 : intensité du dégradé sous le texte
  overlay int not null default 45 check (overlay between 0 and 100),
  position int not null default 0,
  published boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  -- Filtres de la Boutique : { types, collections, brands, tags, promo, news }
  target jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table home_cards enable row level security;
drop policy if exists "publié ou admin" on home_cards;
drop policy if exists "admin écrit" on home_cards;
create policy "publié ou admin" on home_cards for select using (published or is_admin());
create policy "admin écrit" on home_cards for all using (is_admin()) with check (is_admin());
grant select on home_cards to anon, authenticated;
grant insert, update, delete on home_cards to authenticated;

alter table settings
  add column if not exists home_carousel_autoplay boolean not null default true,
  add column if not exists home_carousel_seconds int not null default 5 check (home_carousel_seconds between 2 and 15);

insert into home_cards (name, title, image, position, target)
select * from (values
  ('Bons plans', 'Bons plans', 'https://cdn.shopify.com/s/files/1/0965/7149/0650/collections/Perfumeshots.jpg?v=1761672324&width=900', 0, '{"promo": true}'::jsonb),
  ('Nouveautés', 'Nouveautés', 'https://cdn.shopify.com/s/files/1/0965/7149/0650/collections/2025-08-27T185711.036.jpg?v=1761672261&width=900', 1, '{"news": true}'::jsonb),
  ('Hype du moment', 'Hype du moment', 'https://cdn.shopify.com/s/files/1/0965/7149/0650/collections/Fernando_Gomez.jpg?v=1756314071&width=900', 2, '{"collections": ["nos-meilleures-ventes"]}'::jsonb),
  ('Corps & soins', 'Corps & soins', 'https://cdn.shopify.com/s/files/1/0965/7149/0650/collections/2_a9231b2f-d10d-4802-a839-787ee40a1971.jpg?v=1763294175&width=900', 3, '{"collections": ["produits-corps"]}'::jsonb),
  ('Cheveux', 'Cheveux', 'https://cdn.shopify.com/s/files/1/0965/7149/0650/collections/ELEMIS_PRO-COLLAGEN_TONING_MIST_-_Brume_visage.jpg?v=1763301280&width=900', 4, '{"collections": ["brumes-corps-cheveux"]}'::jsonb),
  ('Maison', 'Maison', 'https://cdn.shopify.com/s/files/1/0965/7149/0650/collections/3_1c1524e7-3bf5-453c-92b3-50b6f70d07f3.jpg?v=1763304766&width=900', 5, '{"collections": ["bougies-parfumees", "lessive"]}'::jsonb)
) as v(name, title, image, position, target)
where not exists (select 1 from home_cards);
