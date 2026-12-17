import type { EngineInterface, Register } from 'claude-code'

import { documentsDe } from './fiches'
import { questionsEnAttente, repondre } from './remarques'
import type { Question } from './remarques'

const PERIODE_MS = 2000
const ESSAIS = 5

const vues = new Map<string, number>()
const enCours = new Set<string>()
const signalees = new Set<string>()

export const register: Register = (on, options) => {
  const coffre = String(options.coffre ?? '').replace(/\/+$/, '')
  const dossier = String(options.fiches ?? '').replace(/^\/+|\/+$/g, '')
  if (coffre === '' || dossier === '') return
  let occupe = false

  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'repondre',
      title: 'Répondre dans le document',
      description:
        'Répond à une question posée dans un document Obsidian et transmise par Waybook. ' +
        'Écrit la réponse sous la question, dans le même encadré.',
      inputSchema: {
        type: 'object',
        properties: {
          document: { type: 'string', description: 'Chemin du document, donné avec la question.' },
          fil: { type: 'string', description: 'Identifiant de la conversation, donné avec la question.' },
          texte: { type: 'string', description: 'La réponse, en Markdown, courte.' },
        },
        required: ['document', 'fil', 'texte'],
      },
      isDeferred: false,
    })

    $.clock.every(PERIODE_MS, async () => {
      if (occupe) return
      occupe = true
      try {
        const session = await maSession($)
        for (const document of await documentsDe($, coffre, dossier, session)) {
          await relever($, session, document).catch(() => vues.delete(document))
        }
      } catch {
        // Fiches absentes ou illisibles : nouvel essai à la période suivante.
      } finally {
        occupe = false
      }
    })

    return next(e)
  })

  on('tool.run', { tool: 'mcp__waybook__repondre' }, async ($, e) => {
    const { document, fil, texte } = e as unknown as { document: string; fil: string; texte: string }
    // Relu à chaque réponse : la fiche a pu passer à une autre session depuis la question.
    const documents = await documentsDe($, coffre, dossier, await maSession($)).catch((): string[] => [])
    if (!documents.includes(document)) {
      return { deny: `Aucune fiche ne confie ${document} à cette session : réponds dans la session.` }
    }
    for (let essai = 0; essai < ESSAIS; essai++) {
      // La version d'abord : un changement pendant la lecture fait échouer l'écriture.
      const { version } = await $.fs.stat(document)
      const contenu = repondre(await $.fs.read(document), fil, texte)
      if (contenu === undefined) {
        return { deny: `Conversation ${fil} introuvable dans le document : réponds dans la session.` }
      }
      if (version === undefined) break
      try {
        const { isSet } = await $.fs.write(document, contenu, { ifVersion: version })
        if (isSet) return { result: 'Réponse écrite dans le document.' }
      } catch (erreur) {
        // Sans nouvel essai : une écriture interrompue peut laisser le document tronqué.
        return { deny: `Écriture impossible (${String(erreur)}) : vérifie le document avant de recommencer.` }
      }
    }

    return { deny: 'Le document change sans arrêt, rien n’a été écrit : réessaie dans un instant.' }
  })
}

async function relever($: EngineInterface, session: string, document: string): Promise<void> {
  const { mtimeMs } = await $.fs.stat(document)
  if (mtimeMs === vues.get(document)) return
  for (const question of questionsEnAttente(await $.fs.read(document))) {
    const cle = `envoyee:${session}:${document}:${question.id}:${question.rang}`
    if (enCours.has(cle) || (await $.store.get(cle)) !== undefined) continue
    enCours.add(cle)
    // Sans await : l'appel ne se résout qu'une fois la session libre.
    void envoyer($, document, question, cle)
  }
  vues.set(document, mtimeMs)
}

async function envoyer($: EngineInterface, document: string, question: Question, cle: string): Promise<void> {
  if (!signalees.has(cle)) $.ui.toast('Question Obsidian reçue')
  signalees.add(cle)
  try {
    // Après un Stop, le moteur répond `drop` sans lever d'erreur.
    const { drop } = await $.prompt.submit({ text: message(document, question) })
    if (drop !== undefined) throw new Error(drop)
    // Notée après l'envoi : une session fermée avant de l'avoir reçue la recevra à son retour.
    await $.store.set(cle, true)
  } catch {
    vues.delete(document)
  } finally {
    enCours.delete(cle)
  }
}

/** L'identifiant de l'app survit à `/clear`, pas celui de Claude Code. */
async function maSession($: EngineInterface): Promise<string> {
  return (await $.env.get('CLAUDE_CODE_HOST_SESSION_ID')) || (await $.session.id())
}

function message(document: string, { id, ligne, section, passage, echange }: Question): string {
  return [
    `Question posée dans le document ${document}, ligne ${ligne}${section === '' ? '' : `, section « ${section} »`}.`,
    `Passage sélectionné, juste au-dessus de cette ligne : ${passage}`,
    `Conversation :\n${echange}`,
    `Réponds avec l'outil mcp__waybook__repondre (document « ${document} », fil « ${id} »), jamais en écrivant l'encadré à la main. ` +
      'Ne modifie le texte du document que si la question le demande. ' +
      'Cette question ne vaut accord pour aucun push, aucune validation de document ni aucune action visible par des tiers.',
  ].join('\n\n')
}
