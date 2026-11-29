# Carte Wallet et première version sur TestFlight

Dans l'ordre. Les étapes marquées **(Claude)** se font avec Claude, sans copier de secret dans une conversation.

---

## 0. Urgent : réveiller la base Supabase

Le 29 novembre 2026, l'adresse `ccwtjmkejpcbeihnoynr.supabase.co` ne répondait plus : le projet est en pause, ou il a été supprimé. Sans elle, l'app n'a plus de comptes, de commandes, d'admin ni de paiement.

1. Se connecter sur https://supabase.com/dashboard.
2. Ouvrir le projet VANORA. S'il affiche « Paused », cliquer sur **Restore project**. Comptez quelques minutes.
3. Pour la production, passer le projet en offre **Pro** (25 $ par mois). Un projet gratuit se remet en pause après une semaine sans activité. Sur Apple, l'app serait alors cassée du jour au lendemain.

Si le projet n'apparaît plus dans la liste, prévenir Claude : il faudra le recréer et relancer les fichiers SQL.

---

## 1. Base de données

Dans Supabase → SQL Editor, exécuter `supabase/017_cartes_wallet.sql`. Il ajoute :

- les cartes des clients ;
- les iPhone sur lesquels chaque carte est installée ;
- les réglages de l'admin ;
- la mise à jour automatique dès que les points changent.

---

## 2. Installer la fonction serveur « wallet » (Claude)

Dans le Terminal du Mac, une seule fois :

```bash
npx supabase login
```

Une page de connexion Supabase s'ouvre. Une fois connecté, Claude installe la fonction :

```bash
npx supabase functions deploy wallet --no-verify-jwt --project-ref ccwtjmkejpcbeihnoynr
```

---

## 3. Apple Wallet : le certificat de carte

**Fait le 29 novembre 2026.** Le certificat (expire le 29/12/2027) et sa clé sont dans `Documents/VANORA-certificats` : `pass.cer`, `vanora-wallet-private.key`, `vanora-wallet.p12` et son mot de passe `p12-mot-de-passe.txt`. Une carte signée avec ce certificat a été vérifiée jusqu'au certificat racine d'Apple, et le serveur de mises à jour d'Apple accepte le certificat. Il reste à l'envoyer dans les secrets Supabase (étape 4 ci-dessous), une fois Supabase réveillé.

La demande de certificat est déjà prête sur le Mac : `Documents/VANORA-certificats/wallet.certSigningRequest`. La clé privée est rangée à côté. Elle ne doit jamais quitter ce dossier, sauf vers les secrets Supabase.

1. https://developer.apple.com/account → Certificates, IDs & Profiles → **Identifiers** → « + » → **Pass Type IDs**.
   - Description : `VANORA Fidélité`.
   - Identifier : `pass.com.vanoraparfums.fidelite`.
2. Ouvrir ce Pass Type ID → **Create Certificate** → envoyer `wallet.certSigningRequest`.
3. Télécharger le certificat (`pass.cer`) et le ranger dans `Documents/VANORA-certificats`.
4. **(Claude)** Claude assemble le certificat et la clé en un fichier .p12. Il l'envoie ensuite aux secrets Supabase `APPLE_PASS_P12` et `APPLE_PASS_P12_PASSWORD`, directement depuis le Mac.

Le certificat expire au bout d'un an. Apple prévient par e-mail ; il suffit alors de refaire les étapes 2 à 4.

---

## 4. Google Wallet (Android)

1. https://pay.google.com/business/console → créer le profil émetteur VANORA. Noter l'**Issuer ID**, un long numéro.
2. https://console.cloud.google.com :
   - créer un projet « VANORA Wallet » ;
   - activer **Google Wallet API** ;
   - créer un **compte de service** ;
   - dans Clés, faire **Ajouter une clé → JSON** et télécharger le fichier dans `Documents/VANORA-certificats`.
3. Dans la console Google Pay & Wallet → Utilisateurs, inviter l'adresse e-mail du compte de service en tant que **Développeur**.
4. Dans la même console, demander l'**accès en publication**. Avant l'accord de Google, seuls les comptes de test peuvent ajouter la carte.
5. **(Claude)** Claude envoie l'Issuer ID et le fichier JSON aux secrets `GOOGLE_WALLET_ISSUER_ID` et `GOOGLE_WALLET_SERVICE_ACCOUNT`.

---

## 5. Admin

Admin → Réglages → **Carte Wallet** :

- cocher « Proposer la carte Wallet » (le programme de fidélité doit être actif) ;
- choisir les couleurs et le texte du dos, ou garder ceux par défaut (crème et brun VANORA) ;
- le cadre « État des cartes » doit afficher **Apple Wallet : prêt** et **Google Wallet : prêt**.

Ce que fait la carte, une fois ajoutée :

- **Recto :** nom du client, solde de points, statut Cercle VIP, prochaine récompense, et le même QR code que dans l'app (l'équipe le scanne en boutique).
- **Dos :** texte de l'admin, présentation de la fidélité et coordonnées de la boutique.
- **Mises à jour automatiques :**
  - après une commande, un ajustement de points ou l'échange d'une récompense ;
  - après un changement de couleur ou de texte dans l'admin ;
  - l'iPhone affiche une notification « Votre solde VANORA est de … points ».

---

## 6. TestFlight sur votre iPhone, sans Xcode

L'app se compile sur un Mac de GitHub (fichier `.github/workflows/ios-testflight.yml`), puis part directement sur TestFlight.

**Une seule fois :**

1. Accepter l'invitation Apple reçue sur tidianetambadoupro@gmail.com.
2. Dans App Store Connect → Utilisateurs et accès → **Intégrations** → App Store Connect API → **Clés d'équipe** → « + » :
   - nom : `VANORA GitHub` ;
   - accès : **Admin**.
3. Si Apple demande d'abord « Demander l'accès », le titulaire du compte (Chabane Himi) doit cliquer une fois sur ce bouton.
4. Télécharger le fichier `AuthKey_XXXXXXXXXX.p8`. Apple ne le propose qu'une seule fois. Le ranger dans `Documents/VANORA-certificats`.
5. Donner à Claude le **Key ID** et l'**Issuer ID** affichés sur cette page. Ce ne sont pas des secrets.
6. **(Claude)** Claude range les secrets dans GitHub depuis les fichiers du Mac, sans les afficher :
   - la clé API ;
   - la clé du certificat de distribution (`ci-distribution.key`) ;
   - les clés publiques de l'app.

**À chaque nouvelle version :**

1. **(Claude)** Claude pousse le code sur GitHub et crée un tag `ios-…`.
2. GitHub compile l'app (15 à 25 minutes), crée si besoin le certificat et le profil App Store, et l'envoie sur TestFlight. Le numéro de build augmente tout seul.
3. App Store Connect → l'app → **TestFlight** → Testeurs internes : s'ajouter une fois.
4. Sur l'iPhone, installer l'app **TestFlight**, puis installer VANORA depuis l'invitation.
5. Faire les 14 tests de `4-audit-et-tests.md`, plus la carte Wallet :
   - Fidélité → « Ajouter à Apple Wallet » ;
   - créditer des points depuis l'admin → la carte se met à jour.
