# Waybook

Un carnet de route pour piloter plusieurs sessions Claude Code depuis Obsidian.

- **Savoir où on en est** : un kanban « à qui de jouer », une fiche par ticket, avec ses documents et le lien vers sa session.
- **Comprendre ce qui bloque** : on sélectionne un passage d'un document, on pose sa question, et la réponse de Claude arrive au même endroit.

État : prototype local, pas encore publié.

## Contenu

| Dossier | Rôle |
|---|---|
| `mod/` | Mod Claude Code : envoie à la session les questions posées dans la note, écrit les réponses |
| `obsidian/` | Plugin Obsidian : bouton « Demander à Claude » sur une sélection, bouton « Répondre » |
| `exemple/` | Petit coffre fictif : le kanban (`Pilotage.base`), trois fiches, deux documents |

## Essayer

1. Ouvrir `exemple/` comme coffre dans Obsidian.
2. Copier `obsidian/` dans `exemple/.obsidian/plugins/waybook/`, puis activer Waybook dans les plugins communautaires.
3. Dans `~/.claude/settings.json`, donner au mod le chemin absolu de la note :

   ```json
   { "pluginConfigs": { "waybook": { "options": { "note": "/chemin/vers/exemple/DEMO-1/contrat.md" } } } }
   ```

4. Lancer Claude Code avec le mod : `claude --plugin-dir /chemin/vers/waybook/mod`.

Le kanban demande une version récente d'Obsidian : il s'affiche en 1.15.1, pas en 1.12.7 (« unknown view type »).

Le mod a besoin d'une version récente de Claude Code : la réservation d'une question (`ifVersion`) marche en 2.1.345 et manque en 2.1.332.

## Format d'une conversation

```markdown
> [!claude|abc123] « passage sélectionné »
> **Moi :** question
>
> **Claude :** réponse
```

Une question est en attente quand le dernier message est de « Moi ». Tout est dans la note : ni base de données, ni service externe.

## Ce qui marche

- Question, réponse et relance, en mode lecture comme en édition.
- Une question ne part qu'une fois, même avec plusieurs sessions ouvertes.

## Ce qui manque

- Une seule note surveillée à la fois, à régler des deux côtés (mod et plugin).
- Aucun lien entre une note et sa session : la première session ouverte avec le mod reçoit la question.
- Le kanban se remplit à la main : rien ne crée une fiche ni ne déplace une carte quand une session avance.
- L'interface et les messages sont en français seulement.

## Garde-fou

Une question posée dans une note n'autorise jamais un push, la validation d'un document ni une action visible par des tiers. Le mod le rappelle à Claude à chaque question.
