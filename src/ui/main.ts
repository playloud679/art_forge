// Docs: docs/modules/ui/shell.md
import { Doc } from '../core/doc'
import { parseDxf } from '../core/dxf'
import { align, bboxOf, booleanOp, centerOf, clone, distribute, ellipseShape, join, mirror, move, newId, polarArray, rectArray, rectShape, reverse, rotate, scale, toDxf, type AlignMode, type BoolOp } from '../core/ops'
import type { OriginXY, Shape } from '../core/types'
import { Editor, type Tool } from './editor'
import { mountCreatePanel } from './create-panel'
import { mountPathsPanel } from './paths-panel'
import { mountProject } from './project'
import { icon } from './icons'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const num = (id: string) => +$<HTMLInputElement>(id).value
const doc = new Doc()
const ed = new Editor($<HTMLCanvasElement>('cv'), doc)

// ---------- toolbar ----------
const TOOLS: [Tool, string, string, string, string?][] = [
  ['select', 'select', 'Seleziona (V)', 'Seleziona'], ['node', 'node', 'Modifica nodi (N)', 'Nodi'], ['polyline', 'polyline', 'Polilinea (P) — Invio per finire, C per chiudere', 'Polilinea'],
  ['rect', 'rect', 'Rettangolo (R)', 'Rettangolo'], ['rectc', 'rectc', 'Rettangolo dal centro (Maiusc+R)', 'Rett. dal centro'], ['circle', 'circle', 'Cerchio (C)', 'Cerchio'], ['ellipse', 'ellipse', 'Ellisse (E)', 'Ellisse'], ['polygon', 'polygon', 'Poligono (G)', 'Poligono'],
  ['star', 'star', 'Stella (S) — trascina dal centro', 'Stella'], ['arc', 'arc', 'Arco per 3 punti (A): inizio, fine, punto sull’arco', 'Arco'],
  // editing tools (second grid in the sidebar)
  ['fillet', 'fillet', 'Raccordo (Maiusc+F): clicca uno spigolo', 'Raccordo', 'editgrid'], ['chamfer', 'chamfer', 'Smusso (Maiusc+C): clicca uno spigolo', 'Smusso', 'editgrid'],
  ['offset', 'offset', 'Offset (O): clicca una figura, dentro o fuori', 'Offset', 'editgrid'],
]
for (const [t, ic, title, label, gridId = 'drawgrid'] of TOOLS) {
  const b = document.createElement('button'); b.innerHTML = icon(ic); b.title = title; b.setAttribute('aria-label', title); b.dataset.tool = t
  b.addEventListener('click', () => ed.setTool(t)); $('tools').append(b)
  const g = document.createElement('button'); g.className = 'b'; g.innerHTML = icon(ic, 16) + `<span>${label}</span>`; g.title = title; g.dataset.tool = t
  g.addEventListener('click', () => ed.setTool(t)); $(gridId).append(g)
}
ed.onTool = t => document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t))
ed.onStatus = s => { $('smsg').textContent = s || 'Pronto' }
ed.onCoords = ({ x, y, size }) => {
  $('sx').textContent = `X: ${x.toFixed(3)}`; $('sy').textContent = `Y: ${y.toFixed(3)}`
  $('sw').textContent = size ? `W: ${size.w.toFixed(3)}` : 'W:'; $('sh').textContent = size ? `H: ${size.h.toFixed(3)}` : 'H:'
}
ed.onTool('select')

// ---------- sidebar tabs (Progetto / Assistente / Percorsi) ----------
document.querySelectorAll<HTMLButtonElement>('#tabs button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll<HTMLElement>('#tabs button').forEach(x => x.classList.toggle('on', x === b))
  document.querySelectorAll<HTMLElement>('.tab').forEach(t => { t.hidden = t.dataset.tab !== b.dataset.t })
}))

// ---------- colour palette bar: Exec/DEFAULT.PAL, in the order ArtCAM shows it ----------
const PALETTE = ['#000000', '#ffffff', '#00ffff', '#3142dd', '#5ebe50', '#d80e22', '#a32ce2', '#ffff80', '#afa036', '#facc14']
const cur = document.createElement('div'); cur.className = 'cur'; cur.title = 'Colore corrente'; cur.innerHTML = '<i style="background:#000"></i>'
$('palette').append(cur)
for (const c of PALETTE) {
  const b = document.createElement('button'); b.className = 'sw'; b.title = `Colore ${c} — applica ai vettori selezionati e ai nuovi`; b.innerHTML = `<i style="background:${c}"></i>`
  b.addEventListener('click', () => {
    const color = c === '#000000' ? '' : c
    doc.color = color
    cur.innerHTML = `<i style="background:${c}"></i>`
    if (doc.selection.length) { doc.checkpoint(); for (const sh of doc.selected) { if (color) sh.color = color; else delete sh.color } doc.emit() }
  })
  $('palette').append(b)
}

// panel buttons: prepend the SVG named in data-ic
document.querySelectorAll<HTMLElement>('[data-ic]').forEach(b => b.insertAdjacentHTML('afterbegin', icon(b.dataset.ic!, 16)))

// ---------- helpers ----------
const sel = () => doc.selected
/** Run a mutation of the selection as one undo step. */
function act(f: (s: Shape[]) => Shape[] | void, min = 1) {
  const s = sel(); if (s.length < min) { $('smsg').textContent = `Seleziona almeno ${min} oggetto/i`; return }
  doc.checkpoint(); const r = f(s); if (r) doc.replaceSelected(r); doc.emit()
}

// ---------- transform panel ----------
const fields = ['px', 'py', 'pw', 'ph'] as const
function syncPanel() {
  const b = bboxOf(sel())
  fields.forEach(id => { const el = $<HTMLInputElement>(id); el.disabled = !b; if (document.activeElement !== el) el.value = b ? (+{ px: b.x0, py: b.y0, pw: b.x1 - b.x0, ph: b.y1 - b.y0 }[id].toFixed(3)).toString() : '' })
}
function applyBox(changed: typeof fields[number]) {
  const s = sel(), b = bboxOf(s); if (!b) return
  const w = b.x1 - b.x0, h = b.y1 - b.y0
  let nw = num('pw') || w, nh = num('ph') || h
  if ($<HTMLInputElement>('lock').checked) { if (changed === 'pw') nh = h * (nw / w); if (changed === 'ph') nw = w * (nh / h) }
  doc.checkpoint()
  const sc = scale(s, { x: b.x0, y: b.y0 }, w ? nw / w : 1, h ? nh / h : 1)
  doc.replaceSelected(move(sc, num('px') - b.x0, num('py') - b.y0)); doc.emit()
}
fields.forEach(id => $(id).addEventListener('change', () => applyBox(id)))
$('rot').addEventListener('click', () => act(s => rotate(s, centerOf(bboxOf(s)!), num('ang') * Math.PI / 180)))
$('flipH').addEventListener('click', () => act(s => mirror(s, centerOf(bboxOf(s)!), 'h')))
$('flipV').addEventListener('click', () => act(s => mirror(s, centerOf(bboxOf(s)!), 'v')))
$('dup').addEventListener('click', () => { doc.checkpoint(); doc.duplicate(); doc.emit() })

// ---------- align / distribute ----------
document.querySelectorAll<HTMLButtonElement>('[data-al]').forEach(b => b.addEventListener('click', () => {
  const mode = b.dataset.al as AlignMode, ref = $<HTMLSelectElement>('aref').value
  act(s => {
    // 'last': the object selected last (selection keeps click order) is the reference and stays put; the others move
    const k = s.length - 1, box = ref === 'page' ? { x0: 0, y0: 0, x1: doc.page.w, y1: doc.page.h } : ref === 'last' ? bboxOf([s[k]!])! : bboxOf(s)!
    const out = align(s, mode, box)
    if (ref === 'last') out[k] = s[k]!
    return out
  }, ref === 'page' ? 1 : 2)
}))
document.querySelectorAll<HTMLButtonElement>('[data-di]').forEach(b => b.addEventListener('click', () => {
  const [axis, by] = b.dataset.di!.split('-') as ['h' | 'v', 'centers' | 'gaps']
  act(s => distribute(s, axis, by), 3)
}))

// ---------- shape ops ----------
document.querySelectorAll<HTMLButtonElement>('[data-bo]').forEach(b => b.addEventListener('click', () => act(s => booleanOp(s, b.dataset.bo as BoolOp), 2)))
$('join').addEventListener('click', () => act(s => join(s), 2))
$('close').addEventListener('click', () => act(s => s.map(x => ({ ...x, closed: !x.closed && x.pts.length > 2 ? true : false }))))
$('rev').addEventListener('click', () => act(s => s.map(reverse)))
$('arect').addEventListener('click', () => act(s => [...s, ...rectArray(s, Math.max(1, num('anx') | 0), Math.max(1, num('any') | 0), num('adx'), num('ady'))]))
$('apol').addEventListener('click', () => act(s => [...s, ...polarArray(s, { x: doc.page.w / 2, y: doc.page.h / 2 }, Math.max(2, num('apn') | 0), num('apd'))]))

// ---------- page / snap / history ----------
const setPage = () => {
  const xy = $<HTMLSelectElement>('pxy').value as OriginXY, z0 = $<HTMLSelectElement>('pz0').value
  doc.page = { w: Math.max(1, num('pgw')), h: Math.max(1, num('pgh')), t: Math.max(0.1, num('pgt')), ...(xy !== 'bl' ? { xy } : {}), ...(z0 === 'bottom' ? { z0: 'bottom' as const } : {}) }
  doc.emit()
}
for (const id of ['pgw', 'pgh', 'pgt', 'pxy', 'pz0']) $(id).addEventListener('change', setPage)
$('grid').addEventListener('change', () => { ed.grid = Math.max(0, num('grid')); ed.render() })
$('sgrid').addEventListener('change', e => { ed.showGrid = (e.target as HTMLInputElement).checked; ed.render() })
$('sg').addEventListener('change', e => {
  ed.snapGrid = (e.target as HTMLInputElement).checked
  if (ed.snapGrid && !ed.showGrid) { ed.showGrid = true; $<HTMLInputElement>('sgrid').checked = true }   // snapping to a grid you cannot see is confusing
  ed.render()
})
$('sp').addEventListener('change', e => { ed.snapPoints = (e.target as HTMLInputElement).checked })
$('snapstep').addEventListener('change', () => { ed.step = Math.max(0, num('snapstep')) })
$('angstep').addEventListener('change', () => { ed.angleStep = Math.max(0, num('angstep')) })
$('sang').addEventListener('change', e => { ed.snapAngles = (e.target as HTMLInputElement).checked })
$('sa').addEventListener('change', e => { ed.snapGuides = (e.target as HTMLInputElement).checked })
$('sd').addEventListener('change', e => { ed.showDims = (e.target as HTMLInputElement).checked; ed.render() })
$('fit').addEventListener('click', () => ed.fit())
$('undo').addEventListener('click', () => doc.undo())
$('redo').addEventListener('click', () => doc.redo())

// ---------- files ----------
function importDxfText(text: string) { doc.checkpoint(); doc.add(parseDxf(text).map(s => ({ ...s, id: newId() }))); doc.emit(); ed.fit() }
$('file').addEventListener('change', async e => {
  const input = e.target as HTMLInputElement, f = input.files?.[0]; if (!f) return
  importDxfText(await f.text()); input.value = ''
})
$('demo').addEventListener('click', () => {
  doc.checkpoint()
  doc.add([rectShape({ x: 20, y: 20 }, { x: 100, y: 70 }), ellipseShape({ x: 140, y: 100 }, 20, 20), rectShape({ x: 40, y: 90 }, { x: 70, y: 120 })], false)
  doc.emit(); ed.fit()
})
$('exp').addEventListener('click', () => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([toDxf(doc.shapes)])); a.download = 'disegno.dxf'; a.click()
})

doc.onChange(syncPanel)
syncPanel(); const createPanel = mountCreatePanel(doc, ed); mountPathsPanel(doc, ed); ed.fit()
// project files (.afg): open, save, new; after a load the page size inputs and the current colour follow the document
const project = mountProject(doc, ed, {
  afterLoad: () => {
    $<HTMLInputElement>('pgw').value = String(doc.page.w); $<HTMLInputElement>('pgh').value = String(doc.page.h); $<HTMLInputElement>('pgt').value = String(doc.page.t)
    $<HTMLSelectElement>('pxy').value = doc.page.xy ?? 'bl'; $<HTMLSelectElement>('pz0').value = doc.page.z0 ?? 'top'
    cur.innerHTML = `<i style="background:${doc.color || '#000'}"></i>`
  },
  importDxf: importDxfText,
})
void project
// a click with a shape tool inserts the panel's shape at that point, on the grid
ed.placeTools = new Set<Tool>(['rect', 'rectc', 'circle', 'ellipse', 'polygon', 'star'])
ed.opApi = { preview: (t, h) => createPanel.opPreview(t, h), apply: (t, h) => createPanel.opApply(t, h) }
ed.placeApi = { plan: () => createPanel.plan(), set: v => createPanel.set(v), commit: () => createPanel.commit(), hover: p => createPanel.hover(p) }
// picking a tool icon makes the "Crea oggetto 2D" panel work on that shape
const markTool = ed.onTool
ed.onTool = t => { markTool(t); createPanel.forTool(t) }
// keep a stable reference for debugging in the console
;(window as unknown as { __doc: Doc; __ed: Editor }).__doc = doc; (window as unknown as { __ed: Editor }).__ed = ed
void clone
