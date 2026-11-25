# Audit des boutons et tests avant soumission

## Ce qui a été vérifié (25 novembre 2026, aperçu web, format iPhone)

**Lecture du code** : chaque bouton de l'app et de l'admin a une action. Aucune action vide, aucun lien « # », aucun texte de remplissage. Les 3 boutons sans action propre (coffret, cartes « Découvrir » et « Réserver » de l'accueil) marchent : le toucher est pris par la carte qui les contient.

**Parcours testés dans l'app :**

| Parcours | Résultat |
|---|---|
| Accueil : 2 tuiles, 4 accès rapides, « Tout voir », bloc conseiller, « Découvrir », « Tout lire » | Chacun ouvre le bon écran |
| Barre du bas : Accueil, Boutique, Conseiller, Journal, Mon compte | OK |
| Conseiller : choix des matières → 3 parfums → fiche | OK, après correction (voir plus bas) |
| Fiche parfum → Ajouter au panier → message → badge du panier (1 article) | OK |
| Panier → Continuer vers le paiement → page de paiement Shopify | OK, rien payé |
| Retirer du panier → panier vide | OK |
| Recherche « oud » → 65 parfums → fiche ; recherche sans résultat → message clair | OK |
| Journal → article → retour | OK |
| Mon compte (déconnecté) : Se connecter, Créer un compte, Commandes, Réservations, Expériences, Favoris, Notifications, Mes données, Aide et contact | Chacun s'ouvre, sans erreur |
| Bouton retour Android : ferme la recherche et la photo plein écran avant de revenir | Vérifié dans le code |

Aucune erreur dans la console pendant ces parcours.

**Corrigé pendant l'audit :**

1. Conseiller : toucher la photo ou le nom d'un parfum proposé ne faisait rien, seul le bouton marchait. Toute la carte ouvre maintenant la fiche.
2. Pyramide olfactive : une note saisie deux fois dans Shopify s'affichait deux fois (« Daim » sur Suedexcess). Elle ne s'affiche plus qu'une fois.
3. Aide et contact : la page affichait « Les coordonnées seront bientôt indiquées ici », ce qu'Apple prend pour une app inachevée. Tant que l'admin est vide, la page propose « Écrire à VANORA », vers la page contact du site.

## À régler dans l'admin avant la soumission

Apple refuse une app qui montre des écrans vides ou « bientôt ». Deux écrans le font aujourd'hui :

- [ ] **Admin → Réglages → La boutique** : adresse, téléphone, e-mail et horaires de la boutique. Ils s'affichent dans Aide et contact.
- [ ] **Expériences** : la page dit « Aucune expérience n'est proposée pour le moment », alors que l'accueil montre « Réserver » et « Vivre le parfum autrement ». Soit ajouter au moins une expérience (Admin → Rendez-vous → Expériences, puis Créneaux), soit **désactiver « Expériences et réservations »** dans Admin → Réglages → Fonctions de l'app : tous les boutons qui y mènent disparaissent alors.

Même règle pour chaque fonction allumée (fidélité, VIP, cartes cadeaux, coffret, sorties) : allumée = remplie, sinon éteinte.

## Tests à faire sur un vrai iPhone (une fois Xcode installé)

Ces points ne se testent pas dans l'aperçu web : ils passent par le téléphone.

| # | Scénario | Attendu |
|---|---|---|
| 1 | Premier lancement | Écran d'accueil de bienvenue, puis accueil |
| 2 | Créer un compte | E-mail de confirmation reçu, le lien rouvre l'app |
| 3 | Mot de passe oublié | E-mail reçu, le lien rouvre l'app et permet d'en choisir un nouveau |
| 4 | Commande payée par carte (fiche Stripe dans l'app) | Commande confirmée, visible dans Mes commandes, e-mail reçu |
| 5 | Commande avec un code promo | Remise appliquée au total |
| 6 | Livraison en point relais | Liste de points relais selon le code postal |
| 7 | Retrait en boutique | Aucun frais de livraison |
| 8 | Paiement abandonné (fermer la fiche) | Retour au panier, rien débité |
| 9 | Carte bancaire refusée (vraie carte, plafond atteint, ou rembourser ensuite) | Message clair, rien débité |
| 10 | Scanner une carte bancaire | La demande d'accès à la caméra montre le texte Vanora |
| 11 | Favoris connecté, puis sur un autre téléphone | Les favoris suivent le compte |
| 12 | Liens légaux (Aide et contact) | Chaque page s'ouvre |
| 13 | Supprimer le compte | Mot de passe redemandé, compte supprimé, retour à l'accueil |
| 14 | Mode avion au lancement | L'app s'ouvre avec le catalogue gardé en mémoire |

Les paiements de test se font en mode réel (clé Stripe live) : faire une petite commande puis la rembourser depuis Stripe.
