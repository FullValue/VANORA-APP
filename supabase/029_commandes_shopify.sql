-- Commandes passées sur la page de paiement Shopify, reçues par la fonction shopify-orders.
-- Une commande Shopify n'est enregistrée qu'une fois : son numéro (#1234) est unique.
-- À exécuter une fois dans l'éditeur SQL de Supabase. Rejouable.
create unique index if not exists checkouts_shopify_order_unique on checkouts (shopify_order) where shopify_order is not null;
