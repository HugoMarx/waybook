import { expect, mock, test } from 'claude-code/testing'

import { lireFiche } from './fiches'

const MOI = 'local_1'
const AUTRE = 'local_2'
const OPTIONS = { options: { coffre: '/coffre', fiches: 'fiches' } }
const CONTRAT = '/reel/DEMO-1/contrat.md'

const fiche = (session: string, ...documents: string[]) =>
  [
    '---',
    'ticket: DEMO',
    `session: "claude://code/continue?session=${session}"`,
    'documents:',
    ...documents.map(d => `  - "[[${d}|Titre]]"`),
    'maj: 2026-12-17',
    '---',
  ].join('\n')

const question = (id: string, texte = 'pourquoi ?') =>
  `# Contrat\n## Colonnes\nLe total est arrondi.\n\n> [!claude|${id}]+ « est arrondi »\n> **Moi :** ${texte}\n`

const fil = (envoi: string) => /fil « (\w+) »/.exec(envoi)?.[1]

/** Un coffre en mémoire où `docs` et `raccourci` sont des liens vers `/reel`. */
async function demarrer(
  $: any,
  on: any,
  fichiers: Record<string, string>,
  env: Record<string, string> = { CLAUDE_CODE_HOST_SESSION_ID: MOI },
) {
  const clock = mock.clock(on)
  mock.store(on)
  mock.env(on, env)
  const reel = (chemin: string) => chemin.replace(/^\/coffre\/(docs|raccourci)\//, '/reel/')
  const versions: Record<string, number> = {}
  const version = (chemin: string) => versions[chemin] ?? 1
  const monde = {
    clock,
    fichiers,
    envois: [] as string[],
    outils: [] as string[],
    illisibles: new Set<string>(),
    sansVersion: false,
    session: 'terminal_1',
    submit: (texte: string): unknown => ({ text: texte }),
    apresLecture: (_chemin: string) => {},
    avantEcriture: () => {},
    ecrire(chemin: string, texte: string) {
      fichiers[chemin] = texte
      versions[chemin] = version(chemin) + 1
    },
    repondre: (fil: string, texte: string, document = CONTRAT) =>
      $.tool.call({ tool: 'mcp__waybook__repondre', document, fil, texte }),
  }
  on('session.start', () => ({ cwd: '/tmp' }))
  on('session.id', () => ({ value: monde.session }))
  on('tool.register', (_: unknown, e: any) => {
    monde.outils.push(e.name)
    return { value: { tool: `mcp__waybook__${e.name}` } }
  })
  on('ui.toast', () => ({ value: undefined }))
  on('fs.list', (_: unknown, e: any) => ({
    value: Object.keys(fichiers)
      .filter(c => c.startsWith(`${e.path}/`))
      .map(c => ({ name: c.slice(e.path.length + 1), kind: 'file', size: 1, mtimeMs: 1, isLink: false })),
  }))
  on('fs.stat', (_: unknown, e: any) => {
    const chemin = reel(e.path)
    if (fichiers[chemin] === undefined) throw new Error('ENOENT')
    return {
      value: {
        kind: 'file',
        size: 1,
        mtimeMs: version(chemin),
        isLink: false,
        realPath: chemin,
        ...(monde.sansVersion ? {} : { version: version(chemin) }),
      },
    }
  })
  on('fs.read', (_: unknown, e: any) => {
    if (monde.illisibles.has(reel(e.path))) return { deny: 'EACCES' }
    const value = fichiers[reel(e.path)]
    monde.apresLecture(reel(e.path))
    return { value }
  })
  on('fs.write', (_: unknown, e: any) => {
    monde.avantEcriture()
    if (e.ifVersion !== version(e.path)) return { value: { isSet: false, version: version(e.path) } }
    monde.ecrire(e.path, e.text)
    return { value: { isSet: true, version: version(e.path) } }
  })
  on('prompt.submit', (_: unknown, e: any) => {
    monde.envois.push(e.text)
    return monde.submit(e.text)
  })
  await $.session.start({ source: 'startup', cwd: '/tmp' })
  await clock.advance(2000)

  return monde
}

test('une question part une fois, la réponse arrive dessous et une relance repart', OPTIONS, async ($, on) => {
  const m = await demarrer($, on, {
    '/coffre/fiches/DEMO-1.md': fiche(MOI, 'docs/DEMO-1/contrat'),
    [CONTRAT]: question('abc123'),
  })
  m.ecrire(CONTRAT, m.fichiers[CONTRAT] + '\nAjout.\n')
  await m.clock.advance(2000)

  expect(m.envois.length).toBe(1)
  expect(m.envois[0]).toContain(`${CONTRAT}, ligne 5, section « Colonnes »`)
  expect(m.envois[0]).toContain('**Moi :** pourquoi ?')

  await m.repondre('abc123', 'Pour le client.')
  await m.clock.advance(2000)

  expect(m.fichiers[CONTRAT]).toContain('> **Moi :** pourquoi ?\n>\n> **Claude :** Pour le client.\n')
  expect(m.envois.length).toBe(1)

  m.ecrire(CONTRAT, m.fichiers[CONTRAT]!.replace('Pour le client.', 'Pour le client.\n>\n> **Moi :** lequel ?'))
  await m.clock.advance(2000)

  expect(m.envois.length).toBe(2)
  expect(m.envois[1]).toContain('**Moi :** lequel ?')
})

test('une session ne reçoit que les questions des documents de ses fiches', OPTIONS, async ($, on) => {
  const m = await demarrer($, on, {
    '/coffre/fiches/DEMO-1.md': fiche(MOI, 'docs/DEMO-1/contrat', 'docs/DEMO-1/carte'),
    '/coffre/fiches/DEMO-2.md': fiche(AUTRE, 'docs/DEMO-2/contrat'),
    [CONTRAT]: question('aaa'),
    '/reel/DEMO-1/carte.md': question('bbb'),
    '/reel/DEMO-2/contrat.md': question('ccc'),
    '/reel/DEMO-3/contrat.md': question('ddd'),
  })

  expect(m.envois.map(fil)).toEqual(['aaa', 'bbb'])
})

test('un document cité pour deux sessions ne part nulle part, même par deux chemins', OPTIONS, async ($, on) => {
  const m = await demarrer($, on, {
    '/coffre/fiches/DEMO-1.md': fiche(MOI, 'docs/DEMO-1/contrat'),
    '/coffre/fiches/DEMO-2.md': fiche(AUTRE, 'raccourci/DEMO-1/contrat'),
    [CONTRAT]: question('aaa'),
  })

  expect(m.envois).toEqual([])
})

test('une modification pendant la réponse est gardée', OPTIONS, async ($, on) => {
  const m = await demarrer($, on, {
    '/coffre/fiches/DEMO-1.md': fiche(MOI, 'docs/DEMO-1/contrat'),
    [CONTRAT]: question('abc123'),
  })
  let reste = 2
  m.avantEcriture = () => {
    if (reste-- > 0) m.ecrire(CONTRAT, `Ajout ${reste}.\n${m.fichiers[CONTRAT]}`)
  }
  await m.repondre('abc123', 'Pour le client.')

  expect(m.fichiers[CONTRAT]).toContain('Ajout 0.\nAjout 1.\n# Contrat')
  expect(m.fichiers[CONTRAT]).toContain('**Claude :** Pour le client.')
})

test('une modification entre la lecture et l’écriture de la réponse est gardée', OPTIONS, async ($, on) => {
  const m = await demarrer($, on, {
    '/coffre/fiches/DEMO-1.md': fiche(MOI, 'docs/DEMO-1/contrat'),
    [CONTRAT]: question('abc123'),
  })
  let reste = 2
  m.apresLecture = chemin => {
    if (chemin === CONTRAT && reste-- > 0) m.ecrire(CONTRAT, `Ajout ${reste}.\n${m.fichiers[CONTRAT]}`)
  }
  await m.repondre('abc123', 'Pour le client.')

  expect(m.fichiers[CONTRAT]).toContain('Ajout 0.\nAjout 1.\n# Contrat')
  expect(m.fichiers[CONTRAT]).toContain('**Claude :** Pour le client.')
})

test('un envoi refusé ou en erreur repart, sans doublon ensuite', OPTIONS, async ($, on) => {
  const refus = [() => ({ drop: 'a Stop stands' }), () => { throw new Error('refus') }]
  const m = await demarrer($, on, {
    '/coffre/fiches/DEMO-1.md': fiche(MOI, 'docs/DEMO-1/contrat'),
  })
  m.submit = texte => (refus.shift() ?? (() => ({ text: texte })))()
  m.ecrire(CONTRAT, question('abc123'))
  for (let i = 0; i < 6; i++) await m.clock.advance(2000)

  expect(m.envois.length).toBe(3)
})

test('une question refusée pendant l’envoi des suivantes repart', OPTIONS, async ($, on) => {
  const ids = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6']
  let refuser = true
  const m = await demarrer($, on, {
    '/coffre/fiches/DEMO-1.md': fiche(MOI, 'docs/DEMO-1/contrat'),
  })
  m.submit = texte => (refuser && texte.includes('fil « q1 »') ? { drop: 'a Stop stands' } : { text: texte })
  m.ecrire(CONTRAT, ids.map(id => question(id)).join('\n'))
  await m.clock.advance(2000)
  refuser = false
  await m.clock.advance(6000)

  expect(m.envois.map(fil)).toEqual([...ids, 'q1'])
})

test('un `claude` lancé par une commande de la session ne surveille rien', OPTIONS, async ($, on) => {
  const m = await demarrer(
    $,
    on,
    { '/coffre/fiches/DEMO-1.md': fiche(MOI, 'docs/DEMO-1/contrat'), [CONTRAT]: question('abc123') },
    { CLAUDE_CODE_HOST_SESSION_ID: MOI, CLAUDE_CODE_CHILD_SESSION: '1' },
  )

  expect(m.envois).toEqual([])
  expect(m.outils).toEqual([])
})

test('en terminal, une question en attente repart vers la session ouverte par /clear', OPTIONS, async ($, on) => {
  const m = await demarrer(
    $,
    on,
    { '/coffre/fiches/DEMO-1.md': fiche('terminal_1', 'docs/DEMO-1/contrat'), [CONTRAT]: question('abc123') },
    {},
  )
  expect(m.envois.length).toBe(1)

  m.session = 'terminal_2'
  m.ecrire('/coffre/fiches/DEMO-1.md', fiche('terminal_2', 'docs/DEMO-1/contrat'))
  await m.clock.advance(4000)

  expect(m.envois.length).toBe(2)
})

test('une fiche illisible ne bloque pas les autres', OPTIONS, async ($, on) => {
  const m = await demarrer($, on, {
    '/coffre/fiches/DEMO-1.md': fiche(AUTRE, 'docs/DEMO-2/contrat'),
    '/coffre/fiches/DEMO-2.md': fiche(MOI, 'docs/DEMO-1/contrat'),
  })
  m.illisibles.add('/coffre/fiches/DEMO-1.md')
  m.ecrire(CONTRAT, question('abc123'))
  await m.clock.advance(2000)
  await m.repondre('abc123', 'Pour le client.')

  expect(m.envois.length).toBe(1)
  expect(m.fichiers[CONTRAT]).toContain('**Claude :** Pour le client.')
})

test('une fiche devenue illisible retient encore ses documents', OPTIONS, async ($, on) => {
  const m = await demarrer($, on, {
    '/coffre/fiches/DEMO-1.md': fiche(MOI, 'docs/DEMO-1/contrat'),
    '/coffre/fiches/DEMO-2.md': fiche(AUTRE, 'docs/DEMO-1/contrat'),
    [CONTRAT]: question('abc123'),
  })
  m.illisibles.add('/coffre/fiches/DEMO-2.md')
  await m.clock.advance(4000)

  expect(m.envois).toEqual([])
})

test('un refus de réponse dit si la fiche ou le document est illisible', OPTIONS, async ($, on) => {
  const m = await demarrer($, on, {
    '/coffre/fiches/DEMO-1.md': fiche(MOI, 'docs/DEMO-1/contrat'),
    [CONTRAT]: question('abc123'),
  })
  m.illisibles.add('/coffre/fiches/DEMO-1.md')
  expect((await m.repondre('abc123', 'Oui.')).text).toContain('Fiches illisibles (DEMO-1.md)')

  m.illisibles = new Set([CONTRAT])
  expect((await m.repondre('abc123', 'Oui.')).text).toContain(`Document ${CONTRAT} illisible`)

  m.illisibles.clear()
  m.sansVersion = true
  expect((await m.repondre('abc123', 'Oui.')).text).toContain(`Document ${CONTRAT} illisible`)
  expect(m.fichiers[CONTRAT]).toBe(question('abc123'))
})

test('une session que la fiche ne nomme plus n’écrit plus dans le document', OPTIONS, async ($, on) => {
  const m = await demarrer($, on, {
    '/coffre/fiches/DEMO-1.md': fiche(MOI, 'docs/DEMO-1/contrat'),
    [CONTRAT]: question('abc123'),
  })
  m.ecrire('/coffre/fiches/DEMO-1.md', fiche(AUTRE, 'docs/DEMO-1/contrat'))
  await m.repondre('abc123', 'Trop tard.')

  expect(m.fichiers[CONTRAT]).toBe(question('abc123'))
})

test('une fiche se lit en liste, entre crochets, avec ou sans lien de session', () => {
  expect(lireFiche(fiche(MOI, 'a/b', 'c.md#Titre'))).toEqual({ session: MOI, documents: ['a/b.md', 'c.md'] })
  expect(lireFiche(`---\nsession: ${MOI}\ndocuments: ["[[a]]", "[[b]]"]\nnote: "[[c]]"\n---`)).toEqual({
    session: MOI,
    documents: ['a.md', 'b.md'],
  })
  expect(lireFiche('---\nsession:\ndocuments:\n- "[[a]]"\n---')).toEqual({ session: '', documents: ['a.md'] })
  expect(lireFiche('Une note sans en-tête.')).toBe(undefined)
})

test('un commentaire YAML ne fait pas partie de la session', () => {
  const session = (champ: string) => lireFiche(`---\nsession: ${champ}\n---`)?.session

  expect(session('local_1 # revue')).toBe('local_1')
  expect(session('"claude://code/continue?session=local_1" # revue')).toBe('local_1')
  expect(session("'local_1' # revue")).toBe('local_1')
  expect(session('# à remplir')).toBe('')
  expect(session('local#1')).toBe('local#1')
})
