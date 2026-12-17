# Waybook

Un carnet de route pour piloter plusieurs sessions Claude Code depuis Obsidian.

- **Savoir où on en est** : un kanban « à qui de jouer », une fiche par ticket, avec ses documents et le lien vers sa session.
- **Comprendre ce qui bloque** : on sélectionne un passage d'un document, on pose sa question, et la réponse de Claude arrive au même endroit.

État : prototype. Il s'installe à la main, voir « Essayer ».

## Contenu

| Dossier | Rôle |
|---|---|
| `mod/` | Mod Claude Code : envoie à chaque session les questions posées dans ses documents, écrit les réponses |
| `obsidian/` | Plugin Obsidian : bouton « Demander à Claude » sur une sélection, bouton « Répondre » |
| `exemple/` | Petit coffre fictif : le kanban (`Pilotage.base`), trois fiches, deux documents |

## Essayer

1. Ouvrir `exemple/` comme coffre dans Obsidian.
2. Copier `obsidian/` dans `exemple/.obsidian/plugins/waybook/`, puis activer Waybook dans les plugins communautaires.
3. Installer le mod, avec la racine du coffre et le dossier des fiches :

   ```bash
   claude plugin marketplace add /chemin/vers/waybook
   ```

   ```bash
   claude plugin install waybook@waybook --config coffre=/chemin/vers/exemple --config fiches=fiches
   ```

4. Dans les réglages du plugin Obsidian, vérifier que « Dossier des fiches » désigne le même dossier (`fiches` par défaut).
5. Remplacer le champ `session` de `fiches/DEMO-1.md` par le lien ou l'identifiant d'une vraie session, ouverte après l'installation, puis poser une question dans `DEMO-1/contrat.md`.

L'identifiant est celui de l'app Claude (`local_…`), ou celui de Claude Code dans un terminal.

Le kanban demande une version récente d'Obsidian : il s'affiche en 1.15.1, pas en 1.12.7 (« unknown view type »).

Le mod a besoin d'une version récente de Claude Code : l'écriture conditionnelle (`ifVersion`) marche en 2.1.345 et manque en 2.1.332.

## Quelle session reçoit la question

La fiche fait foi : une question va à la session nommée par la fiche qui cite le document.

```yaml
session: "claude://code/continue?session=local_…"
documents:
  - "[[DEMO-1/contrat|Contrat]]"
```

- Les liens de `documents` donnent le chemin complet depuis la racine du coffre. Un document peut se trouver derrière un lien symbolique.
- Les boutons n'apparaissent que sur un document cité par une fiche, jamais sur une fiche. Dans une note intégrée (`![[…]]`), « Demander à Claude » n'apparaît pas et « Répondre » refuse en expliquant pourquoi : il faut ouvrir la note elle-même.
- Sans session, ou si deux fiches citent le document pour des sessions différentes, le bouton explique le problème et rien n'est écrit.
- Si la fiche change de session, la nouvelle reçoit toutes les questions restées sans réponse et l'ancienne ne peut plus écrire dans le document.

## Format d'une conversation

```markdown
> [!claude|abc123]+ « passage sélectionné »
> **Moi :** question
>
> **Claude :** réponse
```

Une question est en attente quand le dernier message est de « Moi ». Tout est dans la note : ni base de données, ni service externe.

Le `+` rend la conversation repliable d'un clic sur son titre, ou sur sa flèche en édition. Elle se rouvre quand une réponse arrive et à la réouverture de la note. Avec `-` à la place, elle s'affiche repliée ; sans signe, elle ne se replie pas.

## Ce qui marche

- Question, réponse et relance, en mode lecture comme en édition.
- Plusieurs documents et plusieurs sessions à la fois, chaque question allant à la bonne session.
- Une question posée pendant que Claude travaille attend la fin du tour. Après un arrêt, elle part à la suite du prochain message envoyé à la session.
- Une modification du document pendant la réponse est gardée.
- Si la note change pendant la saisie, la question va sous le bon passage. Si le passage lui-même a changé, rien n'est écrit et le texte saisi reste. Exception en mode lecture : pour une puce sur plusieurs lignes, seule la première est comparée.

## Ce qui manque

- Le kanban se remplit à la main : rien ne crée une fiche ni ne déplace une carte quand une session avance.
- L'interface et les messages sont en français seulement.

## Garde-fou

Une question posée dans une note n'autorise jamais un push, la validation d'un document ni une action visible par des tiers. Le mod le rappelle à Claude à chaque question.

## Licence

MIT, voir `LICENSE`.
