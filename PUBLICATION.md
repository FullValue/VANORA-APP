# Publication de l'app VANORA

## Identité de l'app

- Nom sur l'App Store : VANORA Parfums (sous l'icône : VANORA)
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

1. Sur un projet Supabase vide, exécuter **`supabase/installation_complete.sql`** une seule fois. Il crée toute la base (schema, 002 à 019), vide de tout contenu, d’un seul bloc : en cas d'erreur, rien n'est appliqué. Testé le 29 novembre 2026 sur PostgreSQL 17.
2. Ajouter dans Supabase les secrets `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` et `SHOPIFY_STORE_DOMAIN`. `SHOPIFY_ADMIN_TOKEN` est facultatif : il crée aussi la commande dans Shopify et décompte le stock. Pour Mondial Relay, `MONDIAL_RELAY_ENSEIGNE` et `MONDIAL_RELAY_PRIVATE_KEY`.
3. Installer les fonctions serveur `checkout`, `stripe-webhook` et `relay-points`, avec `--no-verify-jwt`.
   Activer ensuite Mondial Relay et son tarif dans l'admin, onglet Réglages.
4. Vérifier le webhook Stripe : `https://ccwtjmkejpcbeihnoynr.supabase.co/functions/v1/stripe-webhook`, événement `payment_intent.succeeded`.
5. Dans Supabase, Authentication → URL Configuration : Site URL `https://vanora-parfums.com`, Redirect URL `shop.96571490650.app://**`. Configurer un SMTP (Resend ou équivalent) pour les e-mails de confirmation et de mot de passe.
6. Compiler avec `pnpm mobile`, puis ouvrir le projet avec `pnpm ios` ou `pnpm android`.
7. Vérifier sur un vrai téléphone : connexion, commande, suivi et admin.
8. Envoyer à App Store Connect et à Google Play Console.

## Reste à faire avant la soumission

Le dossier `publication/` contient tout ce qu'il faut pour une soumission sans aller-retour :

1. `publication/1-confidentialite-app.md` : texte à ajouter à la politique de confidentialité sur Shopify.
2. `publication/2-fiche-stores.md` : textes de la fiche, réponses aux questionnaires Apple et Google, notes pour la revue.
3. `publication/3-compte-demo.md` : créer le compte de démonstration.
4. `publication/4-audit-et-tests.md` : écrans à remplir ou éteindre dans l'admin, et les 14 tests sur iPhone.
5. `publication/5-fidelite-vip-journal.md` : règles de fidélité et du Cercle VIP à décider.
6. `publication/6-wallet-et-testflight.md` : réveiller Supabase, installer la carte Wallet, envoyer l'app sur TestFlight.
7. `publication/7-brief-application.md` : description complète de l'app, user stories et fonctions, pour remplir les stores.

Restent aussi :
- Captures d'écran des stores, une fois l'app lancée sur simulateur.
- Vérifier la recherche de points relais avec les identifiants Mondial Relay de Vanora.

## Déjà prêt dans le projet iOS

- `ios/App/App/PrivacyInfo.xcprivacy` : déclaration de confidentialité exigée par Apple, identique aux réponses de la fiche.
- Texte d'accès à la caméra (carte bancaire et QR code de fidélité), langue française.
- App réglée pour iPhone uniquement : pas de captures iPad à fournir, pas de revue sur iPad.
- Chiffrement déclaré standard : pas de question d'export à chaque version.

## Le Cercle VANORA V2 (cahier des charges)

1. Base : exécuter `supabase/032_cercle_v2.sql` dans l'éditeur SQL (idempotent, avant ou après 033). Le Cercle reste **désactivé** : les clients gardent l'ancienne carte.
   Exécuter ensuite `033_espace_vendeur.sql`, puis `034_cercle_rattachement.sql` (et de nouveau 034 si 032 est rejoué), `035_cercle_en_boutique.sql` et `036_points_sur_promotions.sql` (1 € payé = 1 point, promotions comprises : écart décidé par rapport au cahier des charges).
2. Fonctions serveur : après 034, redéployer `cercle` et `shopify-orders` (`--no-verify-jwt`).
3. Shopify, application reliée à `SHOPIFY_ADMIN_TOKEN` ou `SHOPIFY_CLIENT_ID` : autorisations `read_orders`, `read_customers`, `write_customers`, `read_discounts`, `write_discounts`.
4. Webhooks Shopify vers `https://ccwtjmkejpcbeihnoynr.supabase.co/functions/v1/shopify-orders` : `orders/create`, `orders/updated`, `orders/cancelled`, `refunds/create`, signés avec `SHOPIFY_WEBHOOK_SECRET`.
5. Recette (voir `supabase/tests/cercle_recette.sql`, 39 cas), puis **Administration › Le Cercle V2 › Mettre en service**. Seuls les achats payés après cette date comptent.

L'application Shopify « VANORA App » appartient à l'organisation de la boutique (créée et installée le 30 décembre 2026). Il suffit de renseigner `SHOPIFY_CLIENT_ID` et `SHOPIFY_CLIENT_SECRET` ; `SHOPIFY_ADMIN_TOKEN`, s'il existe, passe avant. Le contrôle quotidien demande l'extension `pg_cron` : l'activer, puis rejouer 034.

Rattachement des achats :
- **En boutique**, le vendeur scanne la carte, choisit au besoin un bon ou l'offre anniversaire du client (coupé aussitôt dans Shopify) et saisit le montant payé, promotions comprises et sans les cartes cadeaux (réglage « Points en boutique avec le scanner »). Les ventes de la caisse Shopify ne comptent alors pas une seconde fois.
- **Sur le site**, le panier doit envoyer un attribut nommé exactement `Carte VANORA` avec le numéro de carte (`VM` suivi de 10 caractères). Le champ reste à ajouter au thème Shopify. Un numéro inconnu crée une alerte.
- **Contrôle quotidien** : chaque nuit, les commandes récentes sont relues dans Shopify (application reliée, autorisation `read_orders`). Résultat dans Administration › Le Cercle V2.
- **Prix barré = promotion** (décision du 31 décembre 2026) : l'article rapporte des points, mais bloque les bons et l'offre anniversaire pour tout le panier dans l'app et en boutique. Le tarif VIP, choisi article par article par VANORA, n'est pas concerné.
- **Produits éligibles** : indispensable pour que le site applique la même règle. Créer dans Shopify une collection automatique sans les articles en prix barré, visible par l'app, puis saisir son identifiant dans les règles. Laissée vide, les bons s'appliquent à toute la boutique.

Hors de l'app (Shopify Basic) : Shopify ne contrôle que le minimum de sous-total du bon. L'app refuse un bon avec une promotion publique ; sur le site et en caisse, la commande passe, puis l'équipe reçoit une alerte (« cumul » ou « minimum_bon »). Les lignes en promotion publique ne rapportent alors aucun point ; les autres lignes gardent les leurs.

Reste à construire hors de l'app : la rubrique VIP sur le site, l'affichage des droits dans Shopify POS et les précommandes VIP 72 h (application compatible à choisir).
