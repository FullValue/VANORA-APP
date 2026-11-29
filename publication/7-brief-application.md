# Brief complet de l'app VANORA

Ce document décrit l'app telle qu'elle est dans le code au 29 novembre 2026 (commit f1d2b8a). Il sert de référence pour remplir App Store Connect et Google Play. Les textes prêts à coller sont dans `2-fiche-stores.md`.

---

## 1. Carte d'identité

| | |
|---|---|
| Nom sur le store | VANORA Parfums (sous l'icône : VANORA) |
| Éditeur | Vanora Parfums, 30 rue Henri Barbusse, 92000 Nanterre |
| Contact | contact@vanora-parfums.com · https://vanora-parfums.com/pages/contact |
| Identifiant | com.vanoraparfums.app |
| Plateformes | iPhone (iOS) et Android. Pas de version iPad. |
| Langue | Français uniquement |
| Prix | Gratuite, sans publicité, sans abonnement, sans achat intégré Apple |
| Catégories | Shopping (principale), Style de vie (secondaire) |
| Âge | 4+ (Apple), Tout public (Google) |
| Version | 1.0 (build 1) |

---

## 2. À quoi sert l'app

VANORA est la boutique mobile de Vanora Parfums, une parfumerie de niche installée à Nanterre. L'app permet de :

- **découvrir** les parfums des maisons de niche vendues par Vanora ;
- **comprendre** chaque parfum grâce à sa pyramide olfactive ;
- **commander et payer** dans l'app ;
- **suivre ses commandes** ;
- **profiter des avantages client** : fidélité, Cercle VIP, cartes cadeaux, expériences en boutique.

Le catalogue, les prix et les stocks viennent de la boutique Shopify de Vanora : ce sont les mêmes que sur le site. Les contenus de l'app se gèrent dans une administration intégrée, sans nouvelle version :

- la page d'accueil, le journal et les expériences ;
- les règles de fidélité ;
- l'activation de chaque fonction.

**En une phrase :** la parfumerie de niche VANORA dans la poche, pour explorer, commander et vivre la relation avec la boutique.

---

## 3. Pour qui

| Profil | Ce qu'il cherche |
|---|---|
| L'amateur curieux | Découvrir des maisons rares, comprendre les notes, trouver un parfum qui lui ressemble |
| Le client fidèle | Commander vite, suivre ses colis, cumuler des points, retrouver ses favoris |
| Le membre du Cercle VIP | Avant-premières, soirées privées, rendez-vous réservés |
| Celui qui offre | Carte cadeau ou coffret d'échantillons |
| L'équipe Vanora (comptes administrateurs seulement) | Gérer contenus, commandes, clients, fidélité et réservations depuis le téléphone |

---

## 4. User stories

### Visiteur sans compte
- En tant que visiteur, je peux parcourir tout le catalogue sans créer de compte (« Continuer sans compte » au premier lancement).
- Je cherche un parfum par nom, par maison ou par note (« vanille », « oud »…).
- Je filtre la boutique :
  - par famille olfactive, concentration, format et prix maximum ;
  - en ne gardant que les parfums disponibles ;
  - en triant par prix.
- J'ouvre la fiche d'un parfum et je lis :
  - sa pyramide olfactive (tête, cœur, fond), son sillage et sa tenue ;
  - son parfumeur et ses saisons.
- Je choisis mes matières préférées dans le conseiller olfactif et je reçois une sélection de parfums du catalogue.
- Je compose un coffret d'échantillons avec les parfums de mon choix.
- J'ajoute au panier et je paie dans l'app, sans compte.
- Je choisis la livraison à domicile, en point relais ou le retrait en boutique.
- Je suis une commande avec son numéro et mon e-mail.
- Je lis le Journal : matières, familles olfactives, portraits de maisons.
- Je consulte les coordonnées de la boutique et les pages légales.

### Client connecté
- Je crée un compte avec mon e-mail (lien de confirmation) et je récupère mon mot de passe si je l'ai oublié.
- Mes favoris me suivent sur tous mes appareils.
- Je suis prévenu quand un parfum en favori passe en promotion.
- Je retrouve mes commandes, leur statut (préparée, expédiée…) et le lien de suivi du colis.
- Je demande un remboursement depuis une commande.
- Je demande à être prévenu du retour en stock d'un parfum épuisé, ou de l'arrivée d'une prochaine sortie.
- J'envoie une « demande de faveur » à Vanora à partir de mes favoris. La réponse arrive dans mes notifications.
- Je réserve une expérience en boutique : date, créneau, nombre de participants. Je peux ensuite :
  - l'ajouter à mon calendrier ;
  - la déplacer ou l'annuler dans le délai prévu.
- Je cumule des points de fidélité à chaque commande et je les échange contre des récompenses : un avoir utilisable au paiement, ou une attention remise en boutique.
- Je présente mon QR code de membre en boutique, ou ma carte dans Apple Wallet ou Google Wallet, dont le solde se met à jour tout seul.
- J'achète une carte cadeau, envoyée par e-mail avec mon message. Je vérifie le solde d'une carte et je paie une commande avec.
- Je reçois mes notifications dans l'app :
  - commande, réservation, points, réponses de Vanora ;
  - annonces de la boutique.
- Je modifie mon profil et mon adresse.
- Je supprime mon compte depuis l'app, après avoir confirmé mon mot de passe.

### Membre du Cercle VIP
- J'entre dans le Cercle à partir d'un montant d'achats, ou sur invitation de Vanora.
- Je vois les avantages du Cercle et les événements privés.
- Je réserve des places, gratuites ou avec acompte payé dans l'app, et je retrouve mes billets.
- J'accède aux expériences « Réservées au Cercle ».

### Équipe Vanora (comptes administrateurs seulement)
- Dans Mon compte → Administration, je gère toute l'app depuis le téléphone.
- En boutique, je scanne le QR code d'un client pour lui ajouter des points ou lui remettre une récompense.
- Je change le statut d'une commande : le client est prévenu aussitôt.
- J'allume ou j'éteins une fonction (fidélité, VIP, coffret…) : elle apparaît ou disparaît de l'app sans mise à jour.

---

## 5. Les écrans

**Barre du bas :** Accueil · Boutique · Conseiller · Journal · Mon compte.
**En haut :** Recherche · Notifications · Panier.

| Écran | Contenu |
|---|---|
| Bienvenue (1er lancement) | Film, « Se connecter ou créer un compte » ou « Continuer sans compte » |
| Accueil | Accès rapides, nouveautés, promotions, carrousel des maisons, carte membre (connecté), carte cadeau, coffret, conseiller, prochaines sorties, expériences, journal |
| Recherche | Recherches populaires, familles olfactives, maisons, résultats instantanés |
| Boutique | Sélection, maisons, familles, filtres et tri, films et visuels intercalés |
| Fiche parfum | Photos plein écran, contenances, stock, prix (barré si promotion), pyramide olfactive, sillage et tenue, partage, « même maison », « dans le même esprit », « vus récemment », alerte de retour en stock, échantillon en coffret, réserver en boutique |
| Conseiller olfactif | Choix des matières → sélection de parfums du catalogue |
| Coffret découverte | Choix du format, emplacements à remplir, suppléments, récapitulatif |
| Panier | Articles, quantités, sous-total, passage au paiement |
| Paiement | Coordonnées, mode de livraison (domicile, point relais, boutique), code promo, carte cadeau, total, paiement Stripe |
| Confirmation | Numéro de commande, suivi |
| Commandes / Commande | Liste, statut, transporteur et suivi, récapitulatif, demande de remboursement |
| Suivre une commande | Numéro + e-mail, sans compte |
| Journal / Article | Récits, abécédaire des matières, familles, maisons, parfums liés |
| Prochaines sorties | Parfums à venir, « me prévenir » |
| Expériences / Réservation | Liste des expériences, dates, créneaux, participants, confirmation, ajout au calendrier |
| Mes réservations | Déplacer, annuler |
| Fidélité | Carte membre animée, solde, QR code, bouton Wallet, récompenses, historique |
| Cercle VIP | Avantages, événements privés, billets |
| Cartes cadeaux | Achat, message, solde |
| Favoris | Parfums aimés, demande de faveur |
| Notifications | Fil des messages VANORA |
| Mon compte | Accès à tout l'espace client, à la commande en cours et à l'administration (équipe seulement) |
| Profil / Mes données | Coordonnées, adresse, suppression du compte |
| Aide et contact | Coordonnées de la boutique, pages légales : livraison, retours, CGV, CGU, confidentialité, rétractation |

---

## 6. Fonctions qui s'allument et s'éteignent dans l'admin

Réglages → Fonctions de l'app. Règle Apple : une fonction allumée le jour de la revue doit être remplie, sinon elle doit être éteinte.

| Fonction | À vérifier avant la soumission |
|---|---|
| Livraison à domicile, retrait en boutique | Tarifs Shopify et adresse de la boutique |
| Mondial Relay | Identifiants Mondial Relay ajoutés, sinon éteindre |
| Codes promotionnels, remboursements, faveurs | Rien à remplir |
| Conseiller olfactif | Rien à remplir |
| Journal | Au moins 3 articles publiés |
| Expériences et réservations | Au moins une expérience avec des créneaux, sinon éteindre |
| Prochaines sorties | Au moins une sortie, sinon éteindre |
| Espace VIP | Titre, avantages, seuil ou invitations |
| Programme de fidélité | Points par euro + récompenses |
| Carte Wallet | Certificats Apple et Google installés (voyant « prêt ») |
| Cartes cadeaux | Montants proposés |
| Coffret découverte | Au moins un format de coffret |

---

## 7. L'administration intégrée (équipe Vanora)

Visible seulement par les comptes ajoutés dans Réglages → Équipe. Apple ne la verra pas avec le compte de démonstration.

| Rubrique | Contenu |
|---|---|
| Ventes | Commandes (statuts, suivi), Promotions, Demandes de faveur, Cartes cadeaux, Clients (VIP, messages), Fidélité clients (scan QR, points), Récompenses |
| Catalogue | Produits (notes, famille, tenue, masquer), Coffrets, Alertes de stock, Maisons, Shopify |
| Rendez-vous | Réservations, Créneaux, Expériences, Événements VIP, Participants |
| Contenus | Accueil, Films et visuels, Journal, Sorties, Alertes sorties, Cercle VIP, Annonces |
| Réglages | Fonctions de l'app, La boutique, Coffret découverte, Système de points, Carte Wallet, Vente de cartes, Mondial Relay, Équipe |

---

## 8. Paiement et règles Apple

- **Biens physiques uniquement** : parfums livrés ou retirés en boutique. Paiement par Stripe dans l'app, autorisé par la règle 3.1.5(a). Aucun achat intégré Apple n'est nécessaire.
- **Cartes cadeaux** : elles ne servent qu'à acheter des produits physiques. Les billets d'événements VIP concernent des événements en boutique (règle 3.1.3(e)).
- **Fiche de paiement Stripe** : carte bancaire, avec scan possible par la caméra. Apple Pay viendra une fois le Merchant ID créé et relié à Stripe.
- **Version web** : le paiement passe par la page de paiement Shopify. Le coffret découverte et l'achat de cartes cadeaux sont réservés à l'app mobile.
- **Suppression du compte** dans l'app : Mon compte → Mes données → Supprimer mon compte (règle 5.1.1(v)).
- **Données** :
  - collectées pour le fonctionnement de l'app uniquement : nom, e-mail, téléphone, adresse, paiement (traité par Stripe), achats, identifiant, messages à la boutique ;
  - aucun suivi publicitaire, aucune publicité, aucune analyse d'usage.
- **Caméra** : scan de carte bancaire au paiement, et scan des QR codes de fidélité par l'équipe.
- **Pas de contenu créé par les utilisateurs** visible par d'autres utilisateurs, pas de messagerie entre utilisateurs.

---

## 9. Ce que l'app ne fait pas (à ne pas annoncer dans la fiche)

- Pas de notifications push sur l'écran verrouillé : les notifications sont dans l'app. Seule la carte Wallet affiche une alerte quand le solde change.
- Pas de publication programmée des articles du journal.
- Pas de version iPad.
- Pas d'autre langue que le français.
- Pas d'Apple Pay tant que le Merchant ID n'est pas relié à Stripe.

---

## 10. Services utilisés

| Service | Rôle |
|---|---|
| Shopify | Catalogue, prix, stocks, collections, création des commandes |
| Stripe | Paiement par carte dans l'app |
| Supabase | Comptes, commandes, fidélité, réservations, contenus, administration |
| Resend | E-mails (confirmation, mot de passe, cartes cadeaux) |
| Mondial Relay | Recherche de points relais |
| Apple Wallet, Google Wallet | Carte de fidélité |

---

## 11. Où trouver chaque réponse pour App Store Connect

| Champ App Store Connect | Source |
|---|---|
| Nom, sous-titre, mots-clés, description, texte promotionnel | `2-fiche-stores.md` |
| Catégories, âge, prix | Section 1 ci-dessus + `2-fiche-stores.md` |
| Confidentialité de l'app (étiquette) | `2-fiche-stores.md` → Confidentialité de l'app |
| URL de confidentialité, d'assistance, marketing | `2-fiche-stores.md` → Informations de l'app |
| Notes pour la revue (en anglais) | `2-fiche-stores.md` → Notes pour la revue |
| Compte de démonstration | `3-compte-demo.md` |
| Captures d'écran (6,9 pouces) | `2-fiche-stores.md` → Captures d'écran |
| Chiffrement | Déjà déclaré dans l'app : répondre « Non » (HTTPS standard) |
| Tests avant envoi | `4-audit-et-tests.md` |

**À ajouter à la description du store**, si ces fonctions sont allumées et remplies le jour de la revue :

```
LE CERCLE VANORA
Avant-premières, soirées privées et rendez-vous réservés aux membres du Cercle.

PROCHAINES SORTIES
Découvrez les parfums à venir et soyez prévenu de leur arrivée.
```
