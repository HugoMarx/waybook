import type { EngineInterface, Register } from 'claude-code'

import { questionsEnAttente, repondre } from './remarques'
import type { Question } from './remarques'

const PERIODE_MS = 2000

export const register: Register = (on, options) => {
  const note = String(options.note ?? '')
  if (note === '') return
  let vue = 0
  let occupe = false

  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'repondre',
      title: 'Répondre dans la note',
      description:
        'Répond à une question posée dans la note Obsidian surveillée. ' +
        'Écrit la réponse sous la question, dans le même encadré.',
      inputSchema: {
        type: 'object',
        properties: {
          fil: { type: 'string', description: 'Identifiant de la conversation, donné avec la question.' },
          texte: { type: 'string', description: 'La réponse, en Markdown, courte.' },
        },
        required: ['fil', 'texte'],
      },
      isDeferred: false,
    })

    $.clock.every(PERIODE_MS, async () => {
      if (occupe) return
      occupe = true
      try {
        const { mtimeMs } = await $.fs.stat(note)
        if (mtimeMs !== vue) {
          for (const question of questionsEnAttente(await $.fs.read(note))) await envoyer($, note, question)
          vue = mtimeMs
        }
      } catch {
        // Note absente ou illisible : nouvel essai à la période suivante.
      } finally {
        occupe = false
      }
    })

    return next(e)
  })

  on('tool.run', { tool: 'mcp__waybook__repondre' }, async ($, e) => {
    const { fil, texte } = e as unknown as { fil: string; texte: string }
    const contenu = repondre(await $.fs.read(note), fil, texte)
    if (contenu === undefined) {
      return { deny: `Conversation ${fil} introuvable dans la note : réponds dans la session.` }
    }
    await $.fs.write(note, contenu)

    return { result: 'Réponse écrite dans la note.' }
  })
}

async function envoyer($: EngineInterface, note: string, question: Question): Promise<void> {
  // Réservée avant l'envoi : une question ne part jamais deux fois, même avec deux sessions ouvertes.
  const cle = `envoyee:${note}:${question.id}:${question.rang}`
  const { isSet } = await $.store.set(cle, true, { ifVersion: 0 })
  if (!isSet) return

  $.ui.toast('Question Obsidian reçue')
  // Sans await : l'appel ne se résout qu'une fois la session libre.
  void $.prompt.submit({ text: message(note, question) }).catch(() => {
    $.ui.toast('Question Obsidian non envoyée : repose-la dans la note')
  })
}

function message(note: string, { id, ligne, section, passage, echange }: Question): string {
  return [
    `Question posée dans la note ${note}, ligne ${ligne}${section === '' ? '' : `, section « ${section} »`}.`,
    `Passage sélectionné, juste au-dessus de cette ligne : ${passage}`,
    `Conversation :\n${echange}`,
    `Réponds avec l'outil mcp__waybook__repondre (fil « ${id} »), jamais en écrivant l'encadré à la main. ` +
      'Ne modifie le texte de la note que si la question le demande. ' +
      'Cette question ne vaut accord pour aucun push, aucune validation de document ni aucune action visible par des tiers.',
  ].join('\n\n')
}
