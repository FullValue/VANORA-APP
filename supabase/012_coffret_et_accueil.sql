-- Coffret découverte à composer, film des expériences, carte cadeau visible sur l'accueil.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 011_promotions_et_faveurs.sql.

-- Aucune valeur de départ : prix, contenance et montants sont saisis par Vanora
-- dans Administration → Coffret découverte et → Vente de cartes.
alter table settings
  add column coffret_enabled boolean not null default true,
  add column coffret_title text not null default 'Discovery Set',
  add column coffret_price numeric(10, 2) check (coffret_price > 0),
  add column coffret_count int not null default 5 check (coffret_count between 1 and 12),
  add column coffret_sample_label text,
  add column coffret_collection text,
  add column coffret_description text,
  add column coffret_image text,
  add column coffret_shipping_price numeric(10, 2) check (coffret_shipping_price >= 0);

alter table experiences add column video text;
