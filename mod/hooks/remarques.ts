// Une conversation est un callout posé par le plugin Obsidian Waybook :
//   > [!claude|id]+ « passage »
//   > **Moi :** question
//   >
//   > **Claude :** réponse
export type Question = {
  id: string
  /** Rang du dernier message : une relance dans la même conversation est une autre question. */
  rang: number
  ligne: number
  section: string
  passage: string
  echange: string
}

type Conversation = { id: string; debut: number; fin: number; passage: string; lignes: string[] }

const ENTETE = /^\s*> ?\[!claude\|([a-z0-9]+)\][+-]? ?(.*)$/i
const CLOTURE = /^\s*(`{3,}|~{3,})/
const MESSAGE = /^\*\*(Moi|Claude) :\*\*/

/** Les conversations dont le dernier message attend une réponse de Claude. */
export function questionsEnAttente(contenu: string): Question[] {
  const note = contenu.split('\n')

  return conversations(note).flatMap(({ id, debut, passage, lignes }) => {
    const auteurs = lignes.flatMap(l => MESSAGE.exec(l)?.[1] ?? [])
    if (auteurs.at(-1) !== 'Moi') return []
    const titre = note.slice(0, debut).findLast(l => /^#{1,6} /.test(l))

    return [{
      id,
      rang: auteurs.length,
      ligne: debut + 1,
      section: titre?.replace(/^#+ /, '') ?? '',
      passage,
      echange: lignes.join('\n').trim(),
    }]
  })
}

/** Ajoute la réponse au bas de la conversation ; `undefined` si elle n'est plus dans la note. */
export function repondre(contenu: string, id: string, texte: string): string | undefined {
  const note = contenu.split('\n')
  const conversation = conversations(note).find(c => c.id === id)
  if (conversation === undefined) return undefined
  const retrait = /^\s*/.exec(note[conversation.debut] ?? '')?.[0] ?? ''
  const reponse = ['', ...`**Claude :** ${texte.trim()}`.split('\n')].map(l => retrait + `> ${l}`.trimEnd())
  note.splice(conversation.fin + 1, 0, ...reponse)

  return note.join('\n')
}

function conversations(note: string[]): Conversation[] {
  const trouvees: Conversation[] = []
  let cloture: string | undefined
  for (let i = 0; i < note.length; i++) {
    const marque = CLOTURE.exec(note[i] ?? '')?.[1]
    if (cloture !== undefined) {
      if (marque?.startsWith(cloture)) cloture = undefined
      continue
    }
    cloture = marque
    const entete = ENTETE.exec(note[i] ?? '')
    if (entete === null) continue
    const debut = i
    while ((note[i + 1] ?? '').trimStart().startsWith('>')) i++
    trouvees.push({
      id: entete[1] ?? '',
      debut,
      fin: i,
      passage: entete[2] ?? '',
      lignes: note.slice(debut + 1, i + 1).map(l => l.replace(/^\s*> ?/, '')),
    })
  }

  return trouvees
}
