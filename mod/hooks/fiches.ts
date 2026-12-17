import type { EngineInterface } from 'claude-code'

export type Fiche = { session: string; documents: string[] }
export type Documents = { documents: string[]; illisibles: string[] }

const ENTETE = /^---\r?\n([\s\S]*?)\r?\n---/
// Entre guillemets ou nue, sans le commentaire YAML qui peut suivre.
const SESSION = /^session:[ \t]*(?:(["'])(.*?)\1|(.*?))[ \t]*(?:(?<=[ \t])#.*)?$/m
// Du champ « documents » jusqu'au champ suivant : liste à puces ou entre crochets.
const DOCUMENTS = /^documents:.*(?:\r?\n(?:[ \t-].*)?)*/m

const lues = new Map<string, string>()

/** `undefined` si la note n'a pas d'en-tête. Même lecture que `documents()` du plugin Obsidian. */
export function lireFiche(contenu: string): Fiche | undefined {
  const entete = ENTETE.exec(contenu)?.[1]
  if (entete === undefined) return undefined
  const champ = SESSION.exec(entete)
  const session = (champ?.[2] ?? champ?.[3] ?? '').trim()
  const liens = (DOCUMENTS.exec(entete)?.[0] ?? '').matchAll(/\[\[([^\]|#]+)/g)

  return {
    session: /[?&]session=([^&\s]+)/.exec(session)?.[1] ?? session,
    documents: [...liens].map(([, lien = '']) => (lien.trim().endsWith('.md') ? lien.trim() : `${lien.trim()}.md`)),
  }
}

/**
 * Chemins réels des documents dont les questions reviennent à `session`.
 * Un document cité pour deux sessions n'appartient à aucune.
 * Une fiche illisible retient les documents de sa dernière lecture : elle peut les avoir confiés à une autre session.
 */
export async function documentsDe(
  $: EngineInterface,
  coffre: string,
  dossier: string,
  session: string,
): Promise<Documents> {
  const sessions = new Map<string, Set<string>>()
  const fiches = new Set<string>()
  const illisibles: string[] = []
  for (const { name } of await $.fs.list(`${coffre}/${dossier}`)) {
    if (!name.endsWith('.md')) continue
    const chemin = `${coffre}/${dossier}/${name}`
    const reel = await cheminReel($, chemin)
    if (reel === undefined) continue
    fiches.add(reel)
    const contenu = await $.fs.read(chemin).catch(() => undefined)
    if (contenu === undefined) illisibles.push(name)
    else lues.set(chemin, contenu)
    const fiche = lireFiche(contenu ?? lues.get(chemin) ?? '')
    if (fiche === undefined || fiche.session === '') continue
    for (const document of fiche.documents) {
      const cible = await cheminReel($, `${coffre}/${document}`)
      if (cible === undefined) continue
      // '' n'est l'identifiant d'aucune session.
      sessions.set(cible, (sessions.get(cible) ?? new Set()).add(contenu === undefined ? '' : fiche.session))
    }
  }

  const documents = [...sessions].flatMap(([document, citees]) =>
    citees.size === 1 && citees.has(session) && !fiches.has(document) ? [document] : [],
  )

  return { documents, illisibles }
}

async function cheminReel($: EngineInterface, chemin: string): Promise<string | undefined> {
  const stat = await $.fs.stat(chemin, { resolve: true }).catch(() => undefined)

  return stat?.kind === 'file' ? stat.realPath : undefined
}
