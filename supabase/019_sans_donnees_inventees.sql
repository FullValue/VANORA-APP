-- Aucune donnée inventée : tout le contenu vient de Vanora, saisi dans l'admin.
-- Sans montant, la carte cadeau n'est pas en vente ; sans format, le coffret n'existe pas ; sans article, le Journal est masqué.
-- Déjà appliqué sur la base en ligne le 30 novembre 2026 (articles d'exemple, coffret à 25 € et montants 50 à 200 € retirés).
alter table settings
  alter column coffret_price drop default,
  alter column coffret_sample_label drop default,
  alter column gift_cards_enabled set default false;

update settings set gift_card_amounts = null, gift_cards_enabled = false, coffret_price = null, coffret_sample_label = null;
delete from coffret_formats where title = 'Discovery Set' and price = 25;
delete from articles;
