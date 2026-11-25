# Fidélité, Cercle VIP et journal

Ces trois fonctions sont déjà construites dans l'app et se règlent entièrement dans l'admin. Il reste à Vanora de décider des règles et de remplir le contenu. Cette fiche liste chaque décision, avec une proposition à valider ou à changer.

Rappel pour Apple : une fonction allumée doit être remplie. Si une décision n'est pas prise avant la soumission, laissez la fonction éteinte et allumez-la plus tard, sans nouvelle version de l'app.

---

## Fidélité

**Où :** Admin → Réglages → Système de points, puis Admin → Ventes → Récompenses.

Ce que l'app fait déjà :
- Chaque commande passée avec un compte rapporte des points. Une commande annulée n'en rapporte pas.
- Le client voit son solde, la prochaine récompense et ce qu'il lui manque.
- Une récompense peut donner un avoir (code utilisable au paiement) ou se présenter en boutique.
- L'équipe scanne le QR code du client en boutique pour l'identifier.

À décider :

| Décision | Proposition |
|---|---|
| Points par euro dépensé | 1 point par euro |
| Récompense 1 | 150 points : un coffret d'échantillons offert en boutique |
| Récompense 2 | 300 points : avoir de 15 € |
| Récompense 3 | 600 points : avoir de 40 € |
| Texte de présentation | « Chaque euro dépensé vous rapporte un point. Échangez-les contre des attentions VANORA. » |

Avec ces valeurs, un client qui achète deux parfums (environ 300 €) obtient 15 € : environ 5 % de retour, un niveau courant en parfumerie.

À savoir : changer les points par euro ne touche pas aux points déjà gagnés.

---

## Cercle VIP

**Où :** Admin → Contenus → Le Cercle VIP, Admin → Rendez-vous → Événements VIP, Admin → Ventes → Clients.

Ce que l'app fait déjà :
- Un client devient membre dès qu'il atteint un montant d'achats, ou sur invitation depuis « Clients ».
- Les membres voient et réservent des événements privés, gratuits ou payants (paiement dans l'app).
- Une expérience peut être réservée aux membres (« Réservée aux membres du Cercle »).

À décider :

| Décision | Proposition |
|---|---|
| Entrée dans le Cercle | à partir de 1 000 € d'achats, plus des invitations à la main |
| Titre | « Le Cercle VANORA » |
| Avantages (un par ligne) | Avant-premières des nouveautés · Soirées privées en boutique · Conseil personnel sur rendez-vous |
| Premier événement | une date, un lieu, un nombre de places et un prix (ou gratuit) |

Laisser le montant vide rend le Cercle accessible uniquement sur invitation.

---

## Journal

**Où :** Admin → Contenus → Journal.

Ce que l'app fait déjà :
- Trois rubriques : Les matières, Le guide, Les maisons.
- Chaque article a une photo ou un film, un résumé, un temps de lecture, un texte et une collection Shopify liée.
- Un article non coché « publié » reste invisible pour les clients.

Ce qui n'existe pas encore : **la publication programmée**. Aujourd'hui, un article paraît dès qu'on le coche « publié ». Pour l'ajouter, il faudrait :

1. Un champ « Date de parution » dans l'admin.
2. Une règle dans la base : un article n'est visible qu'une fois sa date passée.
3. L'app relit la liste à l'ouverture, ce qui fait apparaître l'article le jour venu sans intervention.

Environ une demi-journée de travail, sans nouvelle version de l'app pour la partie base de données. À faire après la publication, si Vanora veut préparer ses articles à l'avance.

À décider :

| Décision | Proposition |
|---|---|
| Rythme | un article tous les quinze jours |
| Articles prêts le jour de la soumission | au moins 3, un par rubrique |
