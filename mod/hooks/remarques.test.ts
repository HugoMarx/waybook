import { expect, mock, test } from 'claude-code/testing'

import { questionsEnAttente, repondre } from './remarques'

const NOTE = [
  '# Contrat',
  '## Colonnes',
  'Le total est arrondi.',
  '',
  '> [!claude|abc123] « est arrondi »',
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

test('une question part une fois, la réponse arrive dessous et une relance repart', { options: { note: '/coffre/note.md' } }, async ($, on) => {
  const clock = mock.clock(on)
  mock.store(on)
  let contenu = NOTE
  let version = 1
  const envois: string[] = []
  on('session.start', () => ({ cwd: '/tmp' }) as never)
  on('tool.register', (_, e) => ({ value: { tool: `mcp__waybook__${e.name}` } }) as never)
  on('fs.stat', () => ({ value: { kind: 'file', size: contenu.length, mtimeMs: version } }) as never)
  on('fs.read', () => ({ value: contenu }) as never)
  on('fs.write', (_, e) => {
    contenu = e.text
    version++
    return { value: undefined } as never
  })
  on('ui.toast', () => ({ value: undefined }) as never)
  on('prompt.submit', (_, e) => {
    envois.push(e.text)
    return { text: e.text }
  })

  await $.session.start({ source: 'startup', cwd: '/tmp' } as never)
  await clock.advance(2000)
  version++
  await clock.advance(2000)

  expect(envois.length).toBe(1)
  expect(envois[0]).toContain('« est arrondi »')
  expect(envois[0]).toContain('**Moi :** pourquoi ?\ndeuxième ligne')
  expect(envois[0]).toContain('ligne 5, section « Colonnes »')

  await $.tool.call({ tool: 'mcp__waybook__repondre', fil: 'abc123', texte: 'Pour le client.' } as never)
  await clock.advance(2000)

  expect(contenu).toContain('> deuxième ligne\n>\n> **Claude :** Pour le client.\n\n- premier')
  expect(envois.length).toBe(1)

  contenu = contenu.replace('Pour le client.', 'Pour le client.\n>\n> **Moi :** lequel ?')
  version++
  await clock.advance(2000)

  expect(envois.length).toBe(2)
  expect(envois[1]).toContain('**Moi :** lequel ?')
})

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

test('une conversation supprimée ne reçoit rien', () => {
  expect(repondre(NOTE, 'zzz999', 'Oui.')).toBe(undefined)
})
