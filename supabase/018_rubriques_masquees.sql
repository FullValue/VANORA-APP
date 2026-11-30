-- Espace VIP, Expériences et réservations, Prochaines sorties, Coffret découverte : masqués tant que Vanora ne les active pas.
-- Vanora les active dans l'admin → Réglages → Fonctions de l'app, une fois leur contenu prêt.
-- Déjà appliqué sur la base en ligne le 30 novembre 2026.
alter table settings
  alter column feature_experiences set default false,
  alter column feature_launches set default false,
  alter column feature_vip set default false,
  alter column coffret_enabled set default false;

update settings set feature_experiences = false, feature_launches = false, feature_vip = false, coffret_enabled = false;
