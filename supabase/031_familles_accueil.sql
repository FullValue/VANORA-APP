-- Rangée « Votre famille olfactive » de l'accueil : affichable ou non, et titre modifiable depuis le back-office
alter table settings
  add column if not exists feature_families_home boolean not null default true,
  add column if not exists home_families_title text;
