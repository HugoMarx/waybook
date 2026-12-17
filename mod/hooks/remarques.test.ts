import { expect, test } from 'claude-code/testing'

import { questionsEnAttente, repondre } from './remarques'

const NOTE = [
  '# Contrat',
  '## Colonnes',
  'Le total est arrondi.',
  '',
  '> [!claude|abc123]+ « est arrondi »',
  '> **Moi :** pourquoi ?',
  '> deuxième ligne',
  '',
  '- premier point',
  '  > [!claude|def456] « premier »',
  '  > **Moi :** utile ?',
  '  >',
  '  > **Claude :** Oui.',
  '- second point',
].join('\n')

test('une réponse dans une liste garde son retrait, sur plusieurs lignes', () => {
  expect(repondre(NOTE, 'def456', 'Un.\n\nDeux.')).toContain(
    '  > **Claude :** Oui.\n  >\n  > **Claude :** Un.\n  >\n  > Deux.\n- second point',
  )
})

test('un encadré sans identifiant, ou montré dans un bloc de code, ne part pas', () => {
  const question = '> [!claude|abc123] « x »\n> **Moi :** ?'

  expect(questionsEnAttente('> [!claude] Claude\n> **Moi :** ?')).toEqual([])
  expect(questionsEnAttente('```\n' + question + '\n```')).toEqual([])
  expect(questionsEnAttente('```\ncode\n```\n' + question).length).toBe(1)
})

test('le signe de repli ne fait pas partie du passage', () => {
  expect(questionsEnAttente(NOTE).map(q => q.passage)).toEqual(['« est arrondi »'])
})

test('une conversation supprimée ne reçoit rien', () => {
  expect(repondre(NOTE, 'zzz999', 'Oui.')).toBe(undefined)
})
