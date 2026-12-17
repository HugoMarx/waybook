import type { EngineInterface } from 'claude-code'

export type Fiche = { session: string; documents: string[] }

const ENTETE = /^---\r?\n([\s\S]*?)\r?\n---/
const SESSION = /^session:[ \t]*(.*)$/m
// Du champ « documents » jusqu'au champ suivant : liste à puces ou entre crochets.
const DOCUMENTS = /^documents:.*(?:\r?\n(?:[ \t-].*)?)*/m

/** `undefined` si la note n'a pas d'en-tête. Même lecture que `fiche()` du plugin Obsidian. */
export function lireFiche(contenu: string): Fiche | undefined {
  const entete = ENTETE.exec(contenu)?.[1]
  if (entete === undefined) return undefined
  const session = (SESSION.exec(entete)?.[1] ?? '').trim().replace(/^(["'])(.*)\1$/, '$2')
  const liens = (DOCUMENTS.exec(entete)?.[0] ?? '').matchAll(/\[\[([^\]|#]+)/g)

  return {
    session: /[?&]session=([^&\s]+)/.exec(session)?.[1] ?? session,
    documents: [...liens].map(([, lien = '']) => (lien.trim().endsWith('.md') ? lien.trim() : `${lien.trim()}.md`)),
  }
}

/**
 * Chemins réels des documents dont les questions reviennent à `session`.
 * Un document cité pour deux sessions n'appartient à aucune.
 */
export async function documentsDe(
  $: EngineInterface,
  coffre: string,
  dossier: string,
  session: string,
): Promise<string[]> {
  const sessions = new Map<string, Set<string>>()
  const fiches = new Set<string>()
  for (const { name } of await $.fs.list(`${coffre}/${dossier}`)) {
    if (!name.endsWith('.md')) continue
    const chemin = `${coffre}/${dossier}/${name}`
    const reel = await cheminReel($, chemin)
    if (reel === undefined) continue
    fiches.add(reel)
    const fiche = lireFiche(await $.fs.read(chemin))
    if (fiche === undefined || fiche.session === '') continue
    for (const document of fiche.documents) {
      const cible = await cheminReel($, `${coffre}/${document}`)
      if (cible !== undefined) sessions.set(cible, (sessions.get(cible) ?? new Set()).add(fiche.session))
    }
  }

  return [...sessions].flatMap(([document, citees]) =>
    citees.size === 1 && citees.has(session) && !fiches.has(document) ? [document] : [],
  )
}

async function cheminReel($: EngineInterface, chemin: string): Promise<string | undefined> {
  const stat = await $.fs.stat(chemin, { resolve: true }).catch(() => undefined)

  return stat?.kind === 'file' ? stat.realPath : undefined
}
