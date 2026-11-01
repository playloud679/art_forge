// Docs: docs/modules/ui/paths-panel.md
import type { Doc } from '../core/doc'
import { parseCon, runPost } from '../core/post'
import { KIND_LABEL, defaultName, jobOf, makeToolpath, movesOf, toRuntime } from '../core/toolpaths'
import { icon } from './icons'
import { computeFaces, defaultAreas } from '../core/faces'
import type { MultiMode, OpKind, OpParams, Shape, ToolpathDef } from '../core/types'
import type { Editor } from './editor'

// Post-processors are bundled into the page so it also runs from file://
const POSTS = import.meta.glob('../postp/*.{con,CON}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const postTexts: Record<string, string> = Object.fromEntries(Object.entries(POSTS).map(([k, v]) => [k.split('/').pop()!, v]))

/** Cutting length (feed + plunge moves) in mm, and the time it takes at the tool's feed rate. */
function stats(t: ToolpathDef) {
  const m = movesOf(t); let cut = 0, rapid = 0
  for (let i = 1; i < m.length; i++) {
    const a = m[i - 1]!, b = m[i]!, d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
    if (b.kind === 'rapid') rapid += d; else cut += d
  }
  return { moves: m.length, cut, rapid, minutes: t.params.tool.feed > 0 ? cut / t.params.tool.feed : 0 }
}

export function mountPathsPanel(doc: Doc, ed: Editor) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const val = (id: string) => $<HTMLInputElement>(id).value
  const num = (id: string) => parseFloat(val(id)) || 0
  const list = $('tplist'), msg = $('tpmsg'), info = $('tpinfo')
  let anchor = -1, lastSel = '', gcode = '', ext = 'nc'

  const sel = $<HTMLSelectElement>('post')
  for (const n of Object.keys(postTexts).sort((a, b) => a.localeCompare(b))) { const o = document.createElement('option'); o.value = n; o.textContent = n.replace(/\.con$/i, ''); sel.append(o) }

  ed.pathProvider = () => doc.toolpaths.filter(t => t.visible).map(t => ({ moves: movesOf(t), selected: doc.tpSel.includes(t.id) }))
  ed.onDeleteKey = () => {
    if (($('tabs').querySelector('.on') as HTMLElement | null)?.dataset.t !== 'paths' || !doc.tpSel.length) return false
    remove(); return true
  }

  // ---- operation icons (ArtCAM-style buttons instead of a drop-down) ----
  const kinds: OpKind[] = ['profile-out', 'profile-in', 'profile-on', 'pocket', 'drill']
  const grid = $('opgrid')
  for (const k of kinds) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'op'; b.dataset.k = k; b.title = KIND_LABEL[k]
    b.setAttribute('role', 'radio'); b.innerHTML = icon('op-' + k, 30) + `<span>${KIND_LABEL[k]}</span>`
    b.addEventListener('click', () => setKind(k)); grid.append(b)
  }
  const MULTI_HINT: Record<string, string> = {
    areas: 'Tab scorre le aree formate dalle figure; Spazio o clic le includono/escludono; Esc termina la scelta.',
    pocket: 'Con una figura dentro l’altra la tasca lavora l’area tra le due.',
    profile: 'Con una figura dentro l’altra il profilo segue il bordo esterno e quello interno (area tra le due); altrimenti ogni figura a sé.',
  }
  function setKind(k: OpKind) {
    $<HTMLInputElement>('kind').value = k
    grid.querySelectorAll<HTMLButtonElement>('.op').forEach(b => { const on = b.dataset.k === k; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)) })
    $('lstep').hidden = k !== 'pocket'
    $('lmulti').hidden = k === 'drill'; $('multihint').hidden = k === 'drill'
    const m = $<HTMLSelectElement>('multi').value
    $('multihint').textContent = m === 'auto' ? MULTI_HINT[k === 'pocket' ? 'pocket' : 'profile']! : m === 'areas' ? MULTI_HINT.areas! : ''
    $('tpareas').hidden = !(m === 'areas' && k !== 'drill')
    if (k === 'drill') ed.setAreaPick(null)
  }

  // ---- choosing the areas formed by overlapping figures (Tab) ----
  let picked: number[] | null = null, pickKey = '', pickCount = 0
  const closedOf = (shapes: Shape[]) => shapes.filter(s => s.closed && s.pts.length >= 3)
  const keyOf = (shapes: Shape[]) => closedOf(shapes).map(s => s.id).join(',')
  /** The vectors the areas are computed from: the selected toolpath's own source when editing it, else the selection (or everything). */
  function pickBase(): { base: Shape[]; editing: ToolpathDef | null } {
    const cur = doc.selectedPaths, editing = cur.length === 1 && !$<HTMLInputElement>('tpresrc').checked ? cur[0]! : null
    return { base: editing ? editing.source : doc.selection.length ? doc.selected : doc.shapes, editing }
  }
  function startPick() {
    if (val('multi') !== 'areas' || val('kind') === 'drill') return
    const { base, editing } = pickBase()
    const faces = computeFaces(closedOf(base).map(s => s.pts))
    if (!faces.length) { ed.setAreaPick(null); return say('Servono figure chiuse per scegliere le aree') }
    pickKey = keyOf(base); pickCount = faces.length
    picked = [...(editing?.params.multi === 'areas' && editing.params.areas ? editing.params.areas : defaultAreas(faces))]
    ed.setAreaPick(faces, picked)
    say('Scegli le aree: Tab scorre, Spazio o clic includono/escludono, Esc termina.')
  }
  ed.onAreaChange = c => { picked = c; say(`${c.length} ${c.length === 1 ? 'area' : 'aree'} su ${pickCount}`) }
  ed.onAreaExit = () => say('Scelta terminata: premi «Crea percorso» (o «Aggiorna selezionato»).')
  $('multi').addEventListener('change', e => {
    setKind(val('kind') as OpKind)
    ;(e.target as HTMLElement).blur()          // so Tab goes to the canvas instead of the next form field
    if (val('multi') === 'areas') startPick(); else ed.setAreaPick(null)
  })
  $('tpareas').addEventListener('click', startPick)
  setKind('profile-out')

  function params(): OpParams {
    return {
      kind: val('kind') as OpParams['kind'],
      tool: { name: val('tooln'), diameter: num('dia'), spindle: num('rpm'), feed: num('feed'), plunge: num('plunge') },
      depth: num('depth'), passDepth: num('pass'), safeZ: num('safe'), stepover: num('step') / 100, multi: val('multi') as MultiMode, areas: val('multi') === 'areas' && picked ? [...picked] : undefined,
    }
  }
  function fill(t: ToolpathDef) {
    const p = t.params
    $<HTMLInputElement>('tname').value = t.name; $<HTMLInputElement>('tooln').value = p.tool.name
    $<HTMLSelectElement>('multi').value = p.multi ?? 'auto'; picked = p.areas ? [...p.areas] : null; setKind(p.kind)
    for (const [id, v] of [['dia', p.tool.diameter], ['rpm', p.tool.spindle], ['feed', p.tool.feed], ['plunge', p.tool.plunge], ['depth', p.depth], ['pass', p.passDepth], ['safe', p.safeZ], ['step', p.stepover * 100]] as const) $<HTMLInputElement>(id).value = String(+v.toFixed(4))
  }

  function render() {
    list.replaceChildren()
    if (!doc.toolpaths.length) {
      const e = document.createElement('div'); e.className = 'tpempty'; e.textContent = 'Nessun percorso. Seleziona dei vettori e premi «Crea percorso».'; list.append(e)
    }
    doc.toolpaths.forEach((t, i) => {
      const row = document.createElement('div'); row.className = 'tprow' + (doc.tpSel.includes(t.id) ? ' sel' : ''); row.dataset.id = String(t.id)
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = t.name; nm.title = t.name
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = t.visible; cb.title = 'Mostra in 2D'
      cb.addEventListener('click', e => e.stopPropagation())
      cb.addEventListener('change', () => { t.visible = cb.checked; doc.emit() })   // visibility is not part of the cut data, so no cache reset
      row.append(nm, cb)
      row.addEventListener('click', e => {
        const ids = doc.toolpaths.map(x => x.id)
        if (e.shiftKey && anchor >= 0) { const [a, b] = [Math.min(anchor, i), Math.max(anchor, i)]; doc.tpSel = ids.slice(a, b + 1) }
        else if (e.metaKey || e.ctrlKey) { doc.tpSel = doc.tpSel.includes(t.id) ? doc.tpSel.filter(x => x !== t.id) : [...doc.tpSel, t.id]; anchor = i }
        else { doc.tpSel = [t.id]; anchor = i }
        doc.emit(); list.focus()
      })
      row.addEventListener('dblclick', () => { $<HTMLInputElement>('tname').focus(); $<HTMLInputElement>('tname').select() })
      list.append(row)
    })
    const sel1 = doc.selectedPaths, n = sel1.length, has = n > 0
    for (const id of ['tpupdate', 'tpdup', 'tpdel', 'tpup', 'tpdown']) $<HTMLButtonElement>(id).disabled = !has
    $<HTMLButtonElement>('tpdl').disabled = !doc.toolpaths.length
    if (n === 1) {
      const s = stats(sel1[0]!)
      info.textContent = `${s.moves} movimenti · taglio ${s.cut.toFixed(1)} mm · rapidi ${s.rapid.toFixed(1)} mm · circa ${s.minutes < 1 ? (s.minutes * 60).toFixed(0) + ' s' : s.minutes.toFixed(1) + ' min'}`
    } else info.textContent = `${doc.toolpaths.length} percorsi${n > 1 ? ` · ${n} selezionati` : ''}`
    // load the settings of a single selected toolpath into the form, but only when the selection changes
    const key = doc.tpSel.join(',')
    if (key !== lastSel) { lastSel = key; if (n === 1) fill(sel1[0]!) }
    if (ed.areaPick && val('multi') === 'areas' && keyOf(pickBase().base) !== pickKey) startPick()   // the vectors changed under an open choice
    $('tpexp').textContent = n ? `Genera G-code: ${n} ${n === 1 ? 'percorso selezionato' : 'percorsi selezionati'}` : 'Genera G-code: tutti i percorsi'
  }

  const say = (t: string) => { msg.textContent = t }

  function create() {
    const src = doc.selection.length ? doc.selected : doc.shapes
    if (!src.length) return say('Non ci sono vettori: disegna o seleziona qualcosa')
    const p = params(); if (p.tool.diameter <= 0 || p.depth <= 0 || p.passDepth <= 0) return say('Diametro, profondità e passata devono essere positivi')
    if (p.multi === 'areas') {
      if (!picked || keyOf(src) !== pickKey) return say('Prima scegli le aree con «Scegli aree…» (la selezione è cambiata).')
      if (!picked.length) return say('Nessuna area scelta: premi Tab e poi Spazio sull’area da lavorare.')
    }
    const typed = val('tname').trim(), cur = doc.selectedPaths[0]
    const def = makeToolpath(src, p, typed && typed !== cur?.name ? typed : undefined)
    if (!movesOf(def).length) return say(emptyReason(p, src.length))
    ed.setAreaPick(null)
    doc.checkpoint(); doc.addToolpath(def); doc.emit()
    say(`Percorso creato da ${src.length} vettori`)
  }
  /** Why a toolpath came out empty, in words the user can act on. */
  function emptyReason(p: OpParams, n: number) {
    if (p.multi === 'areas') return 'Nessun percorso: le aree scelte sono troppo piccole per l’utensile (o nessuna è scelta).'
    if (p.kind !== 'drill' && n > 1 && p.multi === 'intersect') return 'Nessun percorso: le figure non si intersecano (o l’utensile è troppo largo). Prova «Pari/dispari» o «Ogni figura a sé».'
    return 'Nessun percorso generato: controlla che i vettori siano chiusi e l’utensile non sia troppo largo.'
  }
  function update() {
    const defs = doc.selectedPaths; if (!defs.length) return
    const p = params(); if (p.tool.diameter <= 0 || p.depth <= 0 || p.passDepth <= 0) return say('Diametro, profondità e passata devono essere positivi')
    const resrc = $<HTMLInputElement>('tpresrc').checked
    if (resrc && !doc.selection.length) return say('Seleziona dei vettori per ricalcolare da essi')
    // replace (never mutate) so the cached moves are recomputed
    const next = defs.map(d => ({ ...d, name: defs.length === 1 ? val('tname').trim() || defaultName(p) : d.name, params: p, source: resrc ? doc.selected.map(s => ({ ...s, pts: s.pts.map(q => ({ ...q })) })) : d.source }))
    if (p.multi === 'areas' && (!picked || next.some(d => keyOf(d.source) !== pickKey))) return say('Premi «Scegli aree…» per scegliere le aree di questo percorso.')
    if (next.some(d => !movesOf(d).length)) return say(emptyReason(p, next[0]!.source.length))
    ed.setAreaPick(null)
    doc.checkpoint()
    for (const d of next) doc.replaceToolpath(d)
    doc.emit(); say(defs.length === 1 ? 'Percorso aggiornato' : `${defs.length} percorsi aggiornati`)
  }
  function remove() {
    const ids = [...doc.tpSel]; if (!ids.length) return
    doc.checkpoint(); doc.removeToolpaths(ids); doc.emit(); say(ids.length === 1 ? 'Percorso eliminato' : `${ids.length} percorsi eliminati`)
  }
  function duplicate() {
    const defs = doc.selectedPaths; if (!defs.length) return
    doc.checkpoint()
    const copies = defs.map(d => makeToolpath(d.source, d.params, d.name + ' (copia)'))
    doc.toolpaths.push(...copies); doc.tpSel = copies.map(c => c.id); doc.emit()
  }
  function shift(dir: -1 | 1) {
    const ids = doc.toolpaths.map(t => t.id).filter(i => doc.tpSel.includes(i))
    if (!ids.length) return
    doc.checkpoint()
    for (const id of dir < 0 ? ids : [...ids].reverse()) doc.moveToolpath(id, dir)
    doc.emit()
  }
  function generateCode() {
    const defs = doc.selectedPaths.length ? doc.toolpaths.filter(t => doc.tpSel.includes(t.id)) : doc.toolpaths
    if (!defs.length) return say('Crea almeno un percorso')
    const cfg = parseCon(postTexts[sel.value] ?? '')
    ext = cfg.extension || 'nc'
    const rt = toRuntime(defs)
    gcode = runPost(cfg, rt, { fileName: 'job', ...jobOf(defs) })
    $<HTMLTextAreaElement>('out').value = gcode
    const nt = new Set(rt.map(t => t.tool.number)).size
    say(`G-code: ${defs.length} ${defs.length === 1 ? 'percorso' : 'percorsi'}, ${nt} ${nt === 1 ? 'utensile' : 'utensili'}, ${gcode.split(/\r?\n/).length - 1} righe`)
  }

  $('tpcreate').addEventListener('click', create)
  $('tpupdate').addEventListener('click', update)
  $('tpdel').addEventListener('click', remove)
  $('tpdup').addEventListener('click', duplicate)
  $('tpup').addEventListener('click', () => shift(-1))
  $('tpdown').addEventListener('click', () => shift(1))
  $('tpdl').addEventListener('click', generateCode)
  $('dl').addEventListener('click', () => {
    if (!gcode) generateCode()
    if (!gcode) return
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([gcode])); a.download = `job.${ext.trim() || 'nc'}`; a.click()
  })
  list.addEventListener('keydown', e => {
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove() }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const i = doc.toolpaths.findIndex(t => t.id === doc.tpSel[doc.tpSel.length - 1]), j = Math.min(doc.toolpaths.length - 1, Math.max(0, i + (e.key === 'ArrowUp' ? -1 : 1)))
      if (doc.toolpaths[j]) { doc.tpSel = [doc.toolpaths[j]!.id]; anchor = j; doc.emit() }
    }
  })
  doc.onChange(render)
  render()
}
