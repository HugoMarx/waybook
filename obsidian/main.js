const { realpathSync } = require('fs')
const { MarkdownRenderChild, MarkdownView, Notice, Plugin, PluginSettingTab, Setting } = require('obsidian')

// Le même dossier que l'option « fiches » du mod.
const REGLAGES = { fiches: 'fiches' }
const AUTEUR = 'Moi'
const CLOTURE = /^\s*(`{3,}|~{3,})/
const PUCE = /^(\s*)([-*+]|\d+[.)])\s+/
const CALLOUT_CLAUDE = /^\s*> ?\[!claude\b/i

module.exports = class Waybook extends Plugin {
  async onload() {
    this.reglages = { ...REGLAGES, ...(await this.loadData()) }
    this.addSettingTab(new Reglages(this.app, this))
    this.contextes = new WeakMap()
    this.callouts = new Map()
    this.registerMarkdownPostProcessor((el, ctx) => {
      this.contextes.set(el, ctx)
      const callouts = el.querySelectorAll('.callout[data-callout="claude"]')
      if (callouts.length === 0) return
      const cite = this.documents().has(this.cheminReel(ctx.sourcePath))
      for (const callout of callouts) {
        const suivi = new MarkdownRenderChild(callout)
        suivi.register(() => this.callouts.delete(callout))
        ctx.addChild(suivi)
        this.callouts.set(callout, ctx.sourcePath)
        this.completer(callout, cite)
      }
    })
    // Au démarrage, les notes s'affichent avant que les fiches soient lues.
    this.registerEvent(this.app.metadataCache.on('resolved', () => this.actualiser()))

    this.addCommand({
      id: 'demander',
      name: 'Poser une question sur la sélection',
      checkCallback: verifie => {
        const cible = this.cible()
        if (cible !== undefined && !verifie) this.saisir(cible)
        return cible !== undefined
      },
    })

    this.registerDomEvent(document, 'mouseup', e => {
      if (!this.boite?.contains(e.target)) setTimeout(() => this.proposer(), 0)
    })
    this.registerDomEvent(document, 'mousedown', e => {
      if (!this.boite?.contains(e.target) && !this.boite?.querySelector('textarea')?.value) this.fermer()
    })
    this.registerEvent(this.app.workspace.on('active-leaf-change', () => this.fermer()))
    this.register(() => this.fermer())
  }

  /** Par chemin réel, chaque document cité : ses fiches et leurs sessions. Même règle que `documentsDe()` du mod. */
  documents() {
    const { vault, metadataCache } = this.app
    const documents = new Map()
    const fiches = vault.getMarkdownFiles().filter(f => f.parent?.path === this.reglages.fiches)
    for (const fiche of fiches) {
      const entete = metadataCache.getFileCache(fiche)?.frontmatter
      const lien = String(entete?.session ?? '').trim()
      const session = /[?&]session=([^&\s]+)/.exec(lien)?.[1] ?? lien
      for (const [, brut] of [entete?.documents ?? []].flat().join('\n').matchAll(/\[\[([^\]|#]+)/g)) {
        const cible = brut.trim()
        const complet = vault.getFileByPath(cible.endsWith('.md') ? cible : `${cible}.md`)
        const reel = this.cheminReel((complet ?? metadataCache.getFirstLinkpathDest(cible, fiche.path))?.path)
        if (reel === undefined) continue
        const document = documents.get(reel) ?? { fiches: new Set(), sessions: new Set(), complet: false }
        documents.set(reel, document)
        document.fiches.add(fiche.basename)
        // Le mod ne suit que les chemins complets.
        if (complet === null) continue
        document.complet = true
        if (session !== '') document.sessions.add(session)
      }
    }
    for (const fiche of fiches) documents.delete(this.cheminReel(fiche.path))
    return documents
  }

  cheminReel(chemin) {
    try {
      return realpathSync(this.app.vault.adapter.getFullPath(chemin))
    } catch {
      return undefined
    }
  }

  /** Pourquoi une question sur ce document n'arriverait à aucune session. */
  refus(chemin) {
    const document = this.documents().get(this.cheminReel(chemin))
    if (document === undefined) return 'aucune fiche ne cite ce document.'
    const fiches = [...document.fiches].join(', ')
    if (!document.complet) return `le lien vers ce document doit donner son chemin complet dans le coffre (fiche : ${fiches}).`
    if (document.sessions.size === 0) return `la fiche ne nomme aucune session (${fiches}).`
    if (document.sessions.size > 1) return `ce document est cité pour des sessions différentes (${fiches}).`
    return undefined
  }

  actualiser() {
    const documents = this.documents()
    for (const [callout, chemin] of this.callouts) this.completer(callout, documents.has(this.cheminReel(chemin)))
  }

  /** La vue qui contient `noeud`. Aucune dans une note intégrée : ses lignes ne sont pas celles de la note affichée. */
  vueDe(noeud) {
    const element = noeud instanceof Element ? noeud : noeud.parentElement
    if (!element || element.closest('.markdown-embed')) return undefined
    let vue
    this.app.workspace.iterateAllLeaves(({ view }) => {
      if (view instanceof MarkdownView && view.contentEl.contains(element)) vue = view
    })
    return vue
  }

  /** La sélection en cours et ses lignes dans la note, en mode lecture comme en édition. */
  cible() {
    const selection = window.getSelection()
    if (!selection?.rangeCount || selection.isCollapsed) return undefined
    const plage = selection.getRangeAt(0)
    const noeud = plage.endOffset === 0 ? plage.startContainer : plage.endContainer
    const vue = this.vueDe(noeud)
    if (vue === undefined || vue !== this.vueDe(plage.startContainer)) return undefined
    const passage = selection.toString().trim()
    if (passage === '' || !this.documents().has(this.cheminReel(vue.file?.path))) return undefined

    const element = noeud instanceof Element ? noeud : noeud.parentElement
    const fil = element?.closest('.callout[data-callout="claude"]')?.dataset.calloutMetadata
    const endroit = vue.getMode() === 'preview' ? this.endroitEnLecture(element) : this.endroitEnEdition(vue.editor)
    if (endroit === undefined) return undefined

    return { vue, plage, passage, endroit, fil: fil || undefined }
  }

  endroitEnEdition(editor) {
    return { texte: editor.getValue(), debut: editor.getCursor('from').line, ligne: editor.getCursor('to').line }
  }

  endroitEnLecture(element) {
    for (let el = element; el; el = el.parentElement) {
      const infos = this.contextes.get(el)?.getSectionInfo(el)
      if (!infos) continue
      const item = element.closest('li[data-line]')
      if (!item || !el.contains(item)) return { texte: infos.text, debut: infos.lineStart, ligne: infos.lineEnd }
      const ligne = infos.lineStart + Number(item.dataset.line)
      return { texte: infos.text, debut: ligne, ligne }
    }
    return undefined
  }

  proposer() {
    if (this.boite?.querySelector('textarea')) return
    this.fermer()
    const cible = this.cible()
    if (cible === undefined) return
    this.boite = this.poser(cible.plage.getBoundingClientRect())
    const bouton = this.boite.createEl('button', { text: cible.fil ? 'Relancer Claude' : 'Demander à Claude' })
    // mousedown : un clic viderait d'abord la sélection. Sans stopPropagation, ce même clic refermerait le champ.
    bouton.addEventListener('mousedown', e => {
      e.preventDefault()
      e.stopPropagation()
      this.saisir(cible)
    })
  }

  saisir(cible) {
    this.fermer()
    const refus = this.refus(cible.vue.file.path)
    if (refus !== undefined) {
      new Notice(`Question impossible : ${refus}`, 10000)
      return
    }
    if (cible.plage) CSS.highlights.set('waybook', new Highlight(cible.plage.cloneRange()))
    this.boite = this.poser(cible.rect ?? cible.plage.getBoundingClientRect())
    const champ = this.boite.createEl('textarea', { attr: { rows: '2', placeholder: 'Ta question à Claude…' } })
    this.boite.createDiv({ cls: 'waybook-aide', text: 'Entrée : envoyer · Maj+Entrée : à la ligne · Échap : annuler' })
    // Le champ reste ouvert pendant l'écriture : une seconde Entrée écrirait la question deux fois.
    let enCours = false
    champ.addEventListener('keydown', async e => {
      e.stopPropagation()
      if (e.key === 'Escape') this.fermer()
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
      e.preventDefault()
      const question = champ.value.trim()
      if (question === '' || enCours) return
      enCours = true
      await this.envoyer(cible, question)
      enCours = false
    })
    champ.focus()
  }

  async envoyer({ vue, passage, endroit, fil }, question) {
    try {
      if (vue.getMode() === 'source') await vue.save()
      await this.app.vault.process(vue.file, contenu =>
        fil ? relancer(contenu, fil, question) : demander(contenu, retrouver(contenu, endroit), passage, question),
      )
      this.fermer()
    } catch (erreur) {
      new Notice(`Question non envoyée : ${erreur.message}`)
    }
  }

  completer(callout, cite) {
    callout.querySelector('.waybook-attente, .waybook-repondre')?.remove()
    if (!cite) return
    const fil = callout.dataset.calloutMetadata
    const contenu = callout.querySelector('.callout-content')
    if (!fil || !contenu) return
    const auteurs = [...contenu.querySelectorAll('p > strong:first-child')]
      .map(s => s.textContent)
      .filter(t => t === `${AUTEUR} :` || t === 'Claude :')
    if (auteurs.at(-1) !== 'Claude :') {
      contenu.createDiv({ cls: 'waybook-attente', text: 'En attente de Claude…' })
      return
    }
    const bouton = contenu.createEl('button', { cls: 'waybook-repondre', text: 'Répondre' })
    bouton.addEventListener('mousedown', e => e.stopPropagation())
    bouton.addEventListener('click', e => {
      e.stopPropagation()
      const vue = this.vueDe(callout)
      const chemin = this.callouts.get(callout)
      if (vue !== undefined && vue.file?.path === chemin) this.saisir({ vue, fil, rect: bouton.getBoundingClientRect() })
      else new Notice(`Réponse impossible ici : ouvre la note ${chemin}.`, 10000)
    })
  }

  poser(rect) {
    const boite = document.body.createDiv({ cls: 'waybook-boite' })
    boite.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - 440))}px`
    boite.style.top = `${Math.min(rect.bottom + 6, window.innerHeight - 120)}px`
    return boite
  }

  fermer() {
    CSS.highlights.delete('waybook')
    this.boite?.remove()
    this.boite = undefined
  }
}

class Reglages extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin)
    this.plugin = plugin
  }

  display() {
    this.containerEl.empty()
    new Setting(this.containerEl)
      .setName('Dossier des fiches')
      .setDesc('Chemin dans le coffre. Le même que l’option « fiches » du mod Claude Code.')
      .addText(champ =>
        champ.setValue(this.plugin.reglages.fiches).onChange(async valeur => {
          this.plugin.reglages.fiches = valeur.trim().replace(/^\/+|\/+$/g, '')
          this.plugin.actualiser()
          await this.plugin.saveData(this.plugin.reglages)
        }),
      )
  }
}

/** Ligne actuelle de la fin du passage, d'après le texte de la note à la sélection : elle a pu changer pendant la saisie. */
function retrouver(contenu, { texte, debut, ligne }) {
  // trim : l'éditeur ne garde pas les fins de ligne Windows du fichier.
  const [avant, apres] = [texte, contenu].map(t => t.split('\n').map(l => l.trim()))
  const extrait = (lignes, de, a) => lignes.slice(de, a).join('\n')
  const taille = ligne + 1 - debut
  const passage = extrait(avant, debut, ligne + 1)
  const positions = lignes => lignes.flatMap((_, i) => (extrait(lignes, i, i + taille) === passage ? [i] : []))
  const anciennes = positions(avant)
  const nouvelles = positions(apres)
  const ici = nouvelles[anciennes.indexOf(debut)]
  // Entre passages identiques, le rang ne suffit pas : l'un a pu disparaître et un autre apparaître ailleurs.
  const certain =
    anciennes.length === nouvelles.length &&
    (anciennes.length === 1 ||
      extrait(avant, 0, debut) === extrait(apres, 0, ici) ||
      extrait(avant, ligne + 1) === extrait(apres, ici + taille))
  if (!certain) throw new Error('le passage a changé, ou il se répète dans la note. Copie ta question, ferme le champ avec Échap, puis sélectionne-le à nouveau.')
  return ici + taille - 1
}

function demander(contenu, ligne, passage, question) {
  const lignes = contenu.split('\n')
  let { fin, retrait } = finDeBloc(lignes, ligne)
  // Les questions déjà posées sous ce passage restent au-dessus.
  for (;;) {
    let suivante = fin + 1
    while (suivante < lignes.length && lignes[suivante].trim() === '') suivante++
    if (!CALLOUT_CLAUDE.test(lignes[suivante] ?? '')) break
    fin = finDeBloc(lignes, suivante).fin
  }
  const id = Math.random().toString(36).slice(2, 8).padEnd(6, '0')
  const citation = passage.replace(/\s+/g, ' ')
  const titre = citation.length > 200 ? `${citation.slice(0, 199)}…` : citation
  const bloc = [`> [!claude|${id}]+ « ${titre} »`, ...entree(question)].map(l => retrait + l)
  const colle = retrait !== '' && !lignes[fin].trimStart().startsWith('>')
  const suivanteVide = (lignes[fin + 1] ?? '').trim() === ''
  lignes.splice(fin + 1, 0, ...(colle ? [] : ['']), ...bloc, ...(retrait !== '' || suivanteVide ? [] : ['']))
  return lignes.join('\n')
}

function relancer(contenu, fil, question) {
  const lignes = contenu.split('\n')
  const debut = lignes.findIndex(l => CALLOUT_CLAUDE.test(l) && l.includes(`[!claude|${fil}]`))
  if (debut === -1) throw new Error('la conversation a disparu de la note')
  const retrait = /^\s*/.exec(lignes[debut])[0]
  let fin = debut
  while ((lignes[fin + 1] ?? '').trimStart().startsWith('>')) fin++
  lignes.splice(fin + 1, 0, ...['>', ...entree(question)].map(l => retrait + l))
  return lignes.join('\n')
}

function entree(question) {
  return `**${AUTEUR} :** ${question}`.split('\n').map(l => `> ${l}`.trimEnd())
}

/** Dernière ligne du bloc Markdown qui contient `ligne`, et retrait à donner au callout. */
function finDeBloc(lignes, ligne) {
  const texte = i => lignes[i] ?? ''
  const vide = i => i >= lignes.length || texte(i).trim() === ''

  if (texte(0) === '---') {
    const fin = lignes.indexOf('---', 1)
    if (ligne <= fin) return { fin, retrait: '' }
  }
  for (let i = 0; i <= ligne; i++) {
    const marque = CLOTURE.exec(texte(i))?.[1]
    if (marque === undefined) continue
    let fin = i + 1
    while (fin < lignes.length && !(texte(fin).trim().startsWith(marque) && /^[`~]+$/.test(texte(fin).trim()))) fin++
    if (ligne <= fin) return { fin: Math.min(fin, lignes.length - 1), retrait: '' }
    i = fin
  }
  if (/^#{1,6} /.test(texte(ligne))) return { fin: ligne, retrait: '' }

  const puce = PUCE.exec(texte(ligne))
  let fin = ligne
  if (puce !== null) {
    const base = puce[1].length
    while (!vide(fin + 1) && !/^#{1,6} /.test(texte(fin + 1))) {
      const autre = PUCE.exec(texte(fin + 1))
      if (autre !== null && autre[1].length <= base) break
      fin++
    }
    return { fin, retrait: ' '.repeat(base + puce[2].length + 1) }
  }
  const citation = texte(ligne).trimStart().startsWith('>')
  while (!vide(fin + 1)) {
    const suivante = texte(fin + 1)
    if (/^#{1,6} /.test(suivante) || CLOTURE.test(suivante) || PUCE.test(suivante)) break
    if (suivante.trimStart().startsWith('>') !== citation) break
    fin++
  }
  return { fin, retrait: '' }
}
