# Fiche des stores : textes et réponses à copier

Chaque bloc se copie tel quel dans App Store Connect ou dans la Google Play Console. Les limites de caractères sont respectées.

Une règle d'Apple compte plus que les autres : tout ce que la fiche annonce doit marcher le jour de la revue. Les lignes marquées *(si activé)* ne restent que si la fonction est allumée dans l'admin et remplie (au moins une expérience, une récompense, etc.). Sinon, supprimez la ligne.

---

## App Store Connect

### Informations de l'app

| Champ | Valeur |
|---|---|
| Nom (30 max) | `VANORA Parfums` |
| Sous-titre (30 max) | `La parfumerie de niche` |
| Identifiant de lot | `com.vanoraparfums.app` |
| SKU | `VANORA-IOS-1` |
| Langue principale | Français |
| Catégorie principale | Shopping |
| Catégorie secondaire | Style de vie |
| URL de confidentialité | `https://vanora-parfums.com/policies/privacy-policy` |
| URL d'assistance | `https://vanora-parfums.com/pages/contact` (page vérifiée, elle existe) |
| URL marketing | `https://vanora-parfums.com` |
| Copyright | `2026 Vanora Parfums` |

Le nom « VANORA » seul peut déjà être pris sur l'App Store. « VANORA Parfums » limite ce risque. Sur le téléphone, l'icône affiche toujours « VANORA ».

### Texte promotionnel (170 max, modifiable sans nouvelle revue)

```
Les créations des plus belles maisons de parfumerie de niche, réunies dans une seule app. Explorez, découvrez et commandez en quelques gestes.
```

### Description (4 000 max)

```
VANORA réunit les plus belles créations des maisons de parfumerie de niche.

EXPLORER
Parcourez le catalogue par maison, par famille olfactive ou par matière. Chaque parfum présente sa pyramide olfactive : notes de tête, de cœur et de fond, pour savoir ce que vous allez porter avant même de le sentir.

TROUVER SON PARFUM (si activé)
Choisissez les matières qui vous attirent, comme le cuir, les ambres ou les notes gourmandes, et recevez une sélection de parfums du catalogue qui les contiennent.

COFFRET DÉCOUVERTE (si activé)
Composez votre coffret d'échantillons avec les parfums de votre choix, pour les essayer chez vous avant d'adopter un flacon.

LE JOURNAL
Portraits de maisons, histoires de matières premières et conseils pour bien porter un parfum.

COMMANDER EN TOUTE SIMPLICITÉ
Ajoutez vos parfums au panier, choisissez la livraison à domicile ou en point relais, et payez en toute sécurité directement dans l'app. Suivez ensuite chacune de vos commandes depuis votre compte.

VOTRE COMPTE
Retrouvez vos favoris, vos commandes et vos informations sur tous vos appareils.

FIDÉLITÉ (si activé)
Cumulez des points à chaque commande et échangez-les contre des récompenses. Ajoutez votre carte de fidélité à Apple Wallet : votre solde s'y met à jour tout seul.

EXPÉRIENCES EN BOUTIQUE (si activé)
Réservez un moment en boutique quand Vanora propose des rencontres et des ateliers.

CARTES CADEAUX (si activé)
Offrez une carte cadeau VANORA, envoyée par e-mail à la personne de votre choix.

VANORA Parfums
30 rue Henri Barbusse, 92000 Nanterre
contact@vanora-parfums.com
```

Avant de coller : retirez les blocs *(si activé)* qui ne sont pas en ligne, et le mot « (si activé) » des autres.

### Mots-clés (100 octets max, sans espace après les virgules)

```
parfum,parfumerie,niche,fragrance,eau de parfum,extrait,oud,musc,vanille,cadeau,boutique
```

Le nom et la catégorie comptent déjà : inutile de répéter « vanora » ou « shopping ».

### Nouveautés de la version 1.0

```
Première version de l'app VANORA.
```

### Captures d'écran

Comme l'app est désormais réglée pour iPhone uniquement, une seule taille est exigée : **iPhone 6,9 pouces, 1320 × 2868 pixels**, de 3 à 10 images. Apple la réduit pour les autres iPhone.

Ordre conseillé :

1. Accueil
2. Catalogue (boutique)
3. Fiche parfum avec la pyramide olfactive
4. « Trouver mon parfum »
5. Journal
6. Panier et livraison
7. Mon compte

Les captures se prennent sur le simulateur « iPhone 17 Pro Max » (ou le plus grand disponible), une fois Xcode installé. Elles doivent montrer l'app réelle, sans maquette.

### Classification par âge

Répondre **Aucun** ou **Non** à toutes les questions :

- Violence, contenu sexuel, grossièretés, horreur, drogues, jeux d'argent : Aucun.
- Alcool, tabac ou drogues : Aucun. Les parfums ne sont pas des boissons.
- Contenu généré par les utilisateurs, messagerie entre utilisateurs : Non.
- Accès web non restreint : Non. L'app n'ouvre que les pages de vanora-parfums.com.
- Contrôle parental, vérification d'âge : Non.

Résultat attendu : **4+**.

### Confidentialité de l'app (« étiquette » App Store)

Question « Collectez-vous des données ? » : **Oui**.

Pour chaque donnée ci-dessous, répondre :
- Utilisation : **Fonctionnalité de l'app** (uniquement).
- Liée à l'identité de l'utilisateur : **Oui**.
- Utilisée pour le suivi : **Non**.

| Catégorie Apple | Donnée |
|---|---|
| Coordonnées | Nom |
| Coordonnées | Adresse e-mail |
| Coordonnées | Numéro de téléphone |
| Coordonnées | Adresse physique |
| Informations financières | Informations de paiement |
| Achats | Historique d'achat |
| Identifiants | Identifiant utilisateur |
| Contenu utilisateur | Autre contenu utilisateur (message d'une carte cadeau, demande à la boutique) |

À ne **pas** cocher : localisation, contacts, photos, historique de navigation, données d'usage, diagnostics, identifiant publicitaire. L'app n'en collecte pas.

Ces réponses correspondent au fichier `ios/App/App/PrivacyInfo.xcprivacy` ajouté à l'app. Apple compare les deux.

### Chiffrement (export)

L'app déclare déjà qu'elle n'utilise que le chiffrement standard (HTTPS). App Store Connect ne posera pas la question à chaque version.

### Prix et disponibilité

- Prix : **Gratuit**.
- Pays : France au minimum, plus les pays où Vanora livre.

### Notes pour la revue Apple (champ « Notes »)

```
VANORA is the mobile shop of Vanora Parfums, a niche perfume boutique in Nanterre, France.

DEMO ACCOUNT
Email and password are provided in the Sign-In Information fields above. It is a regular customer account (not staff), so every customer feature can be reviewed. Browsing the catalogue does not require an account.

PAYMENTS
The app sells physical goods (perfumes) delivered by post or picked up in store. Payment is handled by Stripe, as allowed by guideline 3.1.5(a). Gift cards can only be redeemed for physical products, and paid event tickets are for in-person events in our boutique (guideline 3.1.3(e)). No digital content is sold.

ACCOUNT DELETION
My account > Mes données > Supprimer mon compte. The password is asked again before deletion.

CAMERA
The camera is only used to scan a bank card in the Stripe payment sheet (optional), and by Vanora staff to read a customer's loyalty QR code. Staff tools are only visible to staff accounts.

The app is in French. Contact: contact@vanora-parfums.com
```

Les notes sont en anglais : les équipes de revue Apple le lisent toutes, ce qui évite un aller-retour.

---

## Google Play Console

### Fiche principale

| Champ | Valeur |
|---|---|
| Nom de l'app (30 max) | `VANORA Parfums` |
| Description courte (80 max) | `Les plus belles maisons de parfumerie de niche, à explorer et commander.` |
| Catégorie | Shopping |
| E-mail | `contact@vanora-parfums.com` |
| Site web | `https://vanora-parfums.com` |
| Règles de confidentialité | `https://vanora-parfums.com/policies/privacy-policy` |

Description complète : la même que pour Apple.

Images demandées par Google :
- Icône 512 × 512 (à tirer de `resources/icon-only.png`).
- Image de présentation 1024 × 500.
- Au moins 2 captures de téléphone (les mêmes que pour Apple conviennent).

### Contenu de l'app

| Question | Réponse |
|---|---|
| Annonces (publicité) | Non, l'app ne contient pas d'annonces |
| Accès à l'app | Fournir le compte de démonstration (identifiants) |
| Public cible | 18 ans et plus |
| Appli d'actualités | Non |
| Applis gouvernementales, santé, finance | Non |
| Classification du contenu | Catégorie « Achats », toutes les réponses à Non → classé « Tout public » |

### Sécurité des données

- Collecte de données : **Oui**. Partage avec des tiers : **Non** (les prestataires qui agissent pour Vanora ne comptent pas comme un partage selon Google).
- Données chiffrées en transit : **Oui**.
- Les utilisateurs peuvent demander la suppression : **Oui**.
- URL de suppression de compte : `https://vanora-parfums.com/policies/privacy-policy` (la section « Supprimer votre compte » du complément à la politique y explique la démarche).

| Type Google | Donnée | Obligatoire | Finalité |
|---|---|---|---|
| Informations personnelles | Nom, adresse e-mail, adresse, numéro de téléphone, identifiants utilisateur | Oui | Fonctionnalité de l'app, gestion du compte |
| Informations financières | Informations de paiement, historique d'achats | Oui | Fonctionnalité de l'app |
| Messages | Autres messages (carte cadeau, demande à la boutique) | Non | Fonctionnalité de l'app |

### Comptes de test exigés par Google

Un compte développeur Google personnel créé après novembre 2023 doit faire tester l'app par **12 testeurs pendant 14 jours** avant de pouvoir la publier. Ce n'est pas exigé pour un compte d'entreprise (avec numéro D-U-N-S). À vérifier au moment de créer le compte Google Play.
