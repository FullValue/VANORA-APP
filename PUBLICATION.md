# Publication de l'app VANORA

## Identité de l'app

- Nom : VANORA
- Identifiant iOS et Android : `com.vanoraparfums.app`
- Catégorie : Shopping
- Âge : 4+ (aucun contenu sensible ; vente de parfums)
- Assistance : contact@vanora-parfums.com
- Confidentialité : https://vanora-parfums.com/policies/privacy-policy
- Conditions de vente : https://vanora-parfums.com/policies/terms-of-sale

## Fiche des stores (à valider par Vanora)

**Sous-titre (30 caractères maximum)** : La parfumerie de niche

**Description**

VANORA réunit les plus belles créations des maisons de parfumerie de niche.

Explorez le catalogue par maison ou par matière, lisez la pyramide olfactive de chaque parfum et retrouvez une sélection selon les notes que vous aimez.

Commandez et payez directement dans l'app, puis suivez vos commandes depuis votre compte. Réservez aussi un moment en boutique, quand des expériences sont proposées.

**Mots-clés** : parfum, parfumerie, niche, fragrance, eau de parfum, extrait, oud, musc, vanille

## Données à déclarer à Apple et Google

| Donnée | Utilisation | Liée à la personne |
|---|---|---|
| Nom, e-mail, téléphone, adresse | Commande, livraison, réservation, assistance | Oui |
| Moyen de paiement | Traité par Stripe, jamais stocké par Vanora | Oui |
| Historique des commandes | Suivi de commande | Oui |

Pas de publicité et pas de suivi publicitaire. Google Analytics n'est pas activé dans l'app.

## Pour la validation Apple

- Les parfums sont des biens physiques : le paiement par Stripe est autorisé, sans achat intégré Apple.
- La suppression de compte se fait directement dans l’app : Mon compte → Mes données (compte connecté, mot de passe redemandé).
- Un compte de démonstration est à fournir à Apple avec la soumission.

## Ordre de mise en production

1. Exécuter `supabase/002_paiement_et_compte.sql`, `supabase/003_commandes.sql`, `supabase/004_comptes_et_remboursements.sql`, puis `supabase/005_fidelite_et_reservations.sql`, dans Supabase.
2. Ajouter dans Supabase les secrets `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` et `SHOPIFY_STORE_DOMAIN`. `SHOPIFY_ADMIN_TOKEN` est facultatif : il crée aussi la commande dans Shopify et décompte le stock. Pour Mondial Relay, `MONDIAL_RELAY_ENSEIGNE` et `MONDIAL_RELAY_PRIVATE_KEY`.
3. Installer les fonctions serveur `checkout`, `stripe-webhook` et `relay-points`, avec `--no-verify-jwt`.
   Activer ensuite Mondial Relay et son tarif dans l'admin, onglet Réglages.
4. Vérifier le webhook Stripe : `https://ccwtjmkejpcbeihnoynr.supabase.co/functions/v1/stripe-webhook`, événement `payment_intent.succeeded`.
5. Dans Supabase, Authentication → URL Configuration : Site URL `https://vanora-parfums.com`, Redirect URL `shop.96571490650.app://**`. Configurer un SMTP (Resend ou équivalent) pour les e-mails de confirmation et de mot de passe.
6. Compiler avec `pnpm mobile`, puis ouvrir le projet avec `pnpm ios` ou `pnpm android`.
7. Vérifier sur un vrai téléphone : connexion, commande, suivi et admin.
8. Envoyer à App Store Connect et à Google Play Console.

## Reste à faire avant la soumission

- Captures d'écran des stores, une fois l'app lancée sur simulateur.
- Vérifier la recherche de points relais avec les identifiants Mondial Relay de Vanora.
- Contenus de Vanora dans l'admin : expériences, créneaux, récompenses, programme VIP.
