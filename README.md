# Waybook

A logbook for steering several Claude Code sessions from Obsidian.

- **See where things stand**: a "whose turn is it" kanban, one card per ticket, with its documents and the link to its session.
- **Clear up what blocks you**: select a passage in a document, ask your question, and Claude's answer appears in the same place.

Status: prototype. You install it by hand, see "Try it". The interface and messages are in French only for now.

## Contents

| Folder | Role |
|---|---|
| `mod/` | Claude Code mod: sends each session the questions asked in its documents, and writes the answers |
| `obsidian/` | Obsidian plugin: a "Demander à Claude" (Ask Claude) button on a selection, and a "Répondre" (Reply) button |
| `exemple/` | Small fictional vault: the kanban (`Pilotage.base`), three cards, two documents |

## Try it

1. Open `exemple/` as a vault in Obsidian.
2. Copy `obsidian/` to `exemple/.obsidian/plugins/waybook/`, then enable Waybook in the community plugins.
3. Install the mod, giving it the vault root and the cards folder:

   ```bash
   claude plugin marketplace add /path/to/waybook
   ```

   ```bash
   claude plugin install waybook@waybook --config coffre=/path/to/exemple --config fiches=fiches
   ```

   `coffre` is the vault, `fiches` is the cards folder.

4. In the Obsidian plugin settings, check that "Dossier des fiches" (cards folder) points to the same folder (`fiches` by default).
5. In `fiches/DEMO-1.md`, replace the `session` field with the link or identifier of a real session, opened after the installation, then ask a question in `DEMO-1/contrat.md`.

The identifier is the one from the Claude app (`local_…`), or the one from Claude Code in a terminal.

The kanban needs a recent version of Obsidian: it displays in 1.15.1, but not in 1.12.7 ("unknown view type").

The mod needs a recent version of Claude Code: conditional writes (`ifVersion`) work in 2.1.345 and are missing in 2.1.332.

## Which session gets the question

The card is the source of truth: a question goes to the session named by the card that lists the document.

```yaml
session: "claude://code/continue?session=local_…"
documents:
  - "[[DEMO-1/contrat|Contrat]]"
```

- The links in `documents` give the full path from the vault root. A document can sit behind a symbolic link.
- The buttons only appear on a document listed by a card, never on a card itself. In an embedded note (`![[…]]`), "Demander à Claude" does not appear and "Répondre" refuses and explains why: you have to open the note itself.
- If there is no session, or if two cards list the document for different sessions, the button explains the problem and nothing is written.
- If the card switches to another session, the new one receives every question still unanswered, and the old one can no longer write in the document.

## Conversation format

```markdown
> [!claude|abc123]+ « selected passage »
> **Moi :** question
>
> **Claude :** answer
```

`Moi` ("Me") is you. A question is pending when the last message is from `Moi`. Everything lives in the note: no database, no external service.

The `+` makes the conversation collapsible by clicking its title, or its arrow in editing mode. It opens again when an answer arrives and when the note is reopened. With `-` instead, it starts collapsed; with no sign, it does not collapse.

## What works

- Question, answer and follow-up, in both reading and editing modes.
- Several documents and several sessions at once, each question going to the right session.
- A question asked while Claude is working waits for the end of the turn. After an interruption, it is sent after the next message you send to the session.
- A change made to the document while Claude is answering is kept.
- If the note changes while you are typing, the question goes under the right passage. If the passage itself has changed, nothing is written and your text stays. Exception in reading mode: for a bullet that spans several lines, only the first one is compared.

## What is missing

- The kanban is filled in by hand: nothing creates a card or moves it when a session makes progress.
- The interface and messages are in French only.

## Safeguard

A question asked in a note never authorizes a push, the approval of a document, or any action visible to others. The mod reminds Claude of this with every question.

## License

MIT, see `LICENSE`.
