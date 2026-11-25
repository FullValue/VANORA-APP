# Compte de démonstration pour Apple et Google

Apple refuse une app si l'équipe de revue ne peut pas se connecter. Google demande la même chose dans « Accès à l'app ». Il faut donc un compte client qui marche le jour de la revue.

## Le compte

| | |
|---|---|
| E-mail | une adresse que Vanora reçoit, par exemple `revue.app@vanora-parfums.com` (alias de contact@) |
| Mot de passe | un mot de passe dédié, qui ne sert nulle part ailleurs |
| Rôle | client simple. **Jamais administrateur** : l'équipe Apple verrait l'administration |

Une vraie boîte mail est utile : si Apple clique sur « mot de passe oublié », le message arrive chez Vanora et non dans le vide.

## Le créer (5 minutes)

1. Créer l'alias `revue.app@vanora-parfums.com` chez l'hébergeur des e-mails, renvoyé vers contact@.
2. Dans l'app (ou l'aperçu web), Mon compte → Créer un compte, avec cette adresse et le mot de passe dédié.
3. Ouvrir l'e-mail de confirmation et cliquer sur le lien.
4. Se reconnecter dans l'app pour vérifier que le compte marche.
5. Remplir le profil : nom « Revue Apple », un téléphone et une adresse de livraison (celle de la boutique convient).

## Le rendre parlant (facultatif, conseillé)

- Ajouter 2 ou 3 parfums en favoris.
- Si la fidélité est activée : créditer quelques points au compte depuis Admin → Ventes → Fidélité clients, pour que l'écran Fidélité ne soit pas vide.

Inutile de passer une vraie commande : Apple ne l'exige pas, et le paiement Stripe est en mode réel.

## Où mettre les identifiants

- **App Store Connect** → la version → « Informations de connexion » : cocher « Connexion requise », puis e-mail et mot de passe.
- **Google Play Console** → Contenu de l'app → Accès à l'app : « Tout ou partie des fonctionnalités sont restreintes », puis ajouter les mêmes identifiants.

Les identifiants ne se mettent nulle part ailleurs : ni dans l'app, ni dans ce dépôt, ni dans une conversation.

## Après la publication

Garder le compte : Apple le réutilise à chaque nouvelle version. Ne pas changer le mot de passe sans le changer aussi dans les deux consoles.
