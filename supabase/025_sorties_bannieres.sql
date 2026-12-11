-- Prochaines sorties entièrement réglables : film de bannière, surtitre, notes annoncées,
-- et lien vers la fiche du parfum une fois qu'il est arrivé en boutique.
-- À exécuter une fois dans l'éditeur SQL de Supabase. Sans effet si les colonnes existent déjà.
alter table launches
  add column if not exists video text,
  add column if not exists kicker text,
  add column if not exists notes text,
  add column if not exists product_handle text;
