# DEMO-1 — contrat

Document fictif, pour essayer Waybook : sélectionne un passage et clique sur « Demander à Claude ».

## Ce qui change

Un client qui quitte la boutique avec un panier plein reçoit un e-mail de rappel 24 heures plus tard. Un seul rappel part par panier.

> [!claude|demo01]+ « Un seul rappel part par panier »
> **Moi :** Et s'il ajoute un article après le rappel ?
>
> **Claude :** Le panier reste le même, donc aucun second rappel ne part. Seul un nouveau panier relance le délai de 24 heures.

## Comportements

| Situation | Résultat |
|---|---|
| Panier vide | Aucun e-mail |
| Commande passée avant 24 heures | Aucun e-mail |
| Client désinscrit | Aucun e-mail, une ligne dans le journal |

## Hors périmètre

- Le contenu de l'e-mail, fourni par l'équipe marketing.
- Les clients sans compte.
