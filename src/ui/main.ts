// Docs: docs/modules/ui/shell.md
import { Doc } from '../core/doc'
import { version } from '../../package.json'
import { parseDxf } from '../core/dxf'
import { parseSvg } from '../core/svg'
import { align, bboxOf, booleanOp, centerOf, clone, distribute, ellipseShape, join, mirror, move, newId, polarArray, rectArray, rectShape, reverse, rotate, scale, toDxf, type AlignMode, type BoolOp } from '../core/ops'
import type { OriginXY, Shape } from '../core/types'
import { Editor, type Tool } from './editor'
import { mountCreatePanel } from './create-panel'
import { mountPathsPanel } from './paths-panel'
import { mountTextPanel } from './text-panel'
import { mountSeriesPanel } from './series-panel'
import { mountProject } from './project'
import { mountApi } from './api'
import { icon } from './icons'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const num = (id: string) => +$<HTMLInputElement>(id).value
const doc = new Doc()
const ed = new Editor($<HTMLCanvasElement>('cv'), doc)

// ---------- toolbar ----------
const TOOLS: [Tool, string, string, string, string?][] = [
  ['select', 'select', 'Select (V)', 'Select'], ['node', 'node', 'Edit nodes (N)', 'Nodes'], ['polyline', 'polyline', 'Polyline (P) — Enter to finish, C to close', 'Polyline'],
  ['rect', 'rect', 'Rectangle (R)', 'Rectangle'], ['rectc', 'rectc', 'Rectangle from centre (Shift+R)', 'Rect. from centre'], ['circle', 'circle', 'Circle (C)', 'Circle'], ['ellipse', 'ellipse', 'Ellipse (E)', 'Ellipse'], ['polygon', 'polygon', 'Polygon (G)', 'Polygon'],
  ['star', 'star', 'Star (S) — drag from the centre', 'Star'], ['arc', 'arc', '3-point arc (A): start, end, point on the arc', 'Arc'],
  // editing tools (second grid in the sidebar)
  ['fillet', 'fillet', 'Fillet (Shift+F): click a corner', 'Fillet', 'editgrid'], ['chamfer', 'chamfer', 'Chamfer (Shift+C): click a corner', 'Chamfer', 'editgrid'],
  ['offset', 'offset', 'Offset (O): click a shape, inside or outside', 'Offset', 'editgrid'],
  ['move', 'move', 'Move (M): click the base point, then the target point (snaps to points); distance and angle can be typed, Shift = horizontal/vertical. With «Copies» > 0 it leaves a row of copies', 'Move', 'editgrid'],
]
for (const [t, ic, title, label, gridId = 'drawgrid'] of TOOLS) {
  const b = document.createElement('button'); b.innerHTML = icon(ic); b.title = title; b.setAttribute('aria-label', title); b.dataset.tool = t
  b.addEventListener('click', () => ed.setTool(t)); $('tools').append(b)
  const g = document.createElement('button'); g.className = 'b ib'; g.innerHTML = icon(ic, 16) + `<span>${label}</span>`; g.title = title; g.dataset.tool = t
  g.addEventListener('click', () => ed.setTool(t)); $(gridId).append(g)
}
let onTextShow: (on: boolean) => void = () => {}
// Testo is not a canvas tool: its buttons show the Testo section (with the cursor in the text) or hide it again
{
  const sec = $<HTMLDetailsElement>('tsec'), ta = $<HTMLTextAreaElement>('ttext'), btns: HTMLButtonElement[] = []
  const showText = (on: boolean) => {
    sec.hidden = !on; btns.forEach(b => b.classList.toggle('on', on)); onTextShow(on)
    if (!on) return
    document.querySelector<HTMLButtonElement>('#tabs [data-t=assist]')?.click()
    sec.open = true; sec.scrollIntoView({ block: 'nearest' }); ta.focus(); ta.select()
  }
  const title = 'Text: type, choose the font and press «Insert text»'
  const b = document.createElement('button'); b.innerHTML = icon('text'); b.title = title; b.setAttribute('aria-label', title)
  $('tools').insertBefore(b, $('tools').querySelector('[data-tool=fillet]'))   // with the drawing tools
  const g = document.createElement('button'); g.className = 'b ib'; g.innerHTML = icon('text', 16) + '<span>Text</span>'; g.title = title; $('drawgrid').append(g)
  for (const x of [b, g]) { btns.push(x); x.addEventListener('click', () => showText(!!sec.hidden)) }
  $('tclose').addEventListener('click', () => showText(false))
}
let onToolPanels: (t: Tool) => void = () => {}
ed.onTool = t => { document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t)); onToolPanels(t) }
ed.onStatus = s => { $('smsg').textContent = s || 'Ready' }
ed.onCoords = ({ x, y, size }) => {
  $('sx').textContent = `X: ${x.toFixed(3)}`; $('sy').textContent = `Y: ${y.toFixed(3)}`
  $('sw').textContent = size ? `W: ${size.w.toFixed(3)}` : 'W:'; $('sh').textContent = size ? `H: ${size.h.toFixed(3)}` : 'H:'
}
ed.onTool('select')

// ---------- sidebar tabs (Project / Assistant / Toolpaths) ----------
document.querySelectorAll<HTMLButtonElement>('#tabs button[data-t]').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll<HTMLElement>('#tabs button[data-t]').forEach(x => x.classList.toggle('on', x === b))
  document.querySelectorAll<HTMLElement>('.tab').forEach(t => { t.hidden = t.dataset.tab !== b.dataset.t })
  document.body.classList.toggle('notools', b.dataset.t !== 'assist'); dispatchEvent(new Event('resize'))   // drawing toolbar only in the Assistant
  if (b.dataset.t !== 'assist' && ed.tool !== 'select') ed.setTool('select')   // leaving the Assistant releases its drawing/editing tool
}))
// accordion: in a [data-acc] container opening a section closes its sibling sections (those marked .keep stay as they are)
document.querySelectorAll<HTMLElement>('[data-acc]').forEach(c => c.addEventListener('toggle', e => {
  const d = e.target as HTMLDetailsElement
  if (d.parentElement !== c || !d.open || d.classList.contains('keep')) return
  for (const x of c.querySelectorAll<HTMLDetailsElement>(':scope > details:not(.keep)')) if (x !== d) x.open = false
}, true))   // 'toggle' does not bubble: listen in the capture phase

// ---------- colour palette bar: ten basic swatches ----------
const PALETTE = ['#000000', '#ffffff', '#00ffff', '#3142dd', '#5ebe50', '#d80e22', '#a32ce2', '#ffff80', '#afa036', '#facc14']
const cur = document.createElement('div'); cur.className = 'cur'; cur.title = 'Current colour'; cur.innerHTML = '<i style="background:#000"></i>'
$('palette').append(cur)
for (const c of PALETTE) {
  const b = document.createElement('button'); b.className = 'sw'; b.title = `Colour ${c} — applies to the selected vectors and to new ones`; b.innerHTML = `<i style="background:${c}"></i>`
  b.addEventListener('click', () => {
    const color = c === '#000000' ? '' : c
    doc.color = color
    cur.innerHTML = `<i style="background:${c}"></i>`
    if (doc.selection.length) { doc.checkpoint(); for (const sh of doc.selected) { if (color) sh.color = color; else delete sh.color } doc.emit() }
  })
  $('palette').append(b)
}

// panel buttons: the SVG named in data-ic before the label (in a <span>, hidden in compact mode; the tooltip keeps the name)
document.querySelectorAll<HTMLElement>('[data-ic]').forEach(b => {
  const label = b.textContent!.trim()
  b.innerHTML = icon(b.dataset.ic!, 16) + `<span>${b.innerHTML}</span>`; b.title ||= label
  if (!b.dataset.act) b.classList.add('ib')   // the file buttons (New, Open, Save…) keep their label
})

// compact mode: the Selezione commands also get a small icon in the left toolbar, one group per sub-heading, each a
// separator apart; they only click the sidebar button (whose fields — angle, align reference — stay in the sidebar)
{
  const tools = $('tools'), sep = () => { const d = document.createElement('div'); d.className = 'sep'; return d }
  const firstEdit = tools.querySelector('[data-tool=fillet]')
  tools.insertBefore(sep(), firstEdit)                        // drawing | editing
  let group = 'Transform', open = false
  for (const el of $('ssec').children) {
    if (el.classList.contains('settings')) { group = el.textContent!.replace(/\s*\(.*\)$/, ''); open = false; continue }
    for (const b of el.matches('[data-ic]') ? [el as HTMLElement] : [...el.querySelectorAll<HTMLElement>('[data-ic]')]) {
      if (!open) { tools.append(sep()); open = true }
      // the two array icons are in the left toolbar in both modes; the other commands only in compact mode
      const c = document.createElement('button'); c.className = group === 'Array' ? 'cmd always' : 'cmd'; c.innerHTML = icon(b.dataset.ic!, group === 'Array' ? 18 : 16)
      c.title = `${group}: ${b.title}`; c.setAttribute('aria-label', c.title); c.addEventListener('click', () => b.click()); tools.append(c)
    }
  }
}

// compact mode (icons only), remembered in this browser
{
  const btn = $<HTMLButtonElement>('compact')
  btn.innerHTML = icon('compact', 14)
  const set = (on: boolean) => {
    document.body.classList.toggle('compact', on); btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on))
    try { localStorage.setItem('artforge.compact', on ? '1' : '0') } catch { /* private window: not remembered */ }
  }
  let saved = false
  try { saved = localStorage.getItem('artforge.compact') === '1' } catch { /* not available */ }
  set(saved)
  btn.addEventListener('click', () => set(!document.body.classList.contains('compact')))
}

// version at the right of the status bar, a link to the repository
$('ver').textContent = `ArtForge ${version}`

// interface zoom (− / % / + in the status bar): CSS zoom on <html> via --uiz, remembered in this browser
{
  const set = (z: number) => {
    z = Math.min(2, Math.max(0.6, Math.round(z * 10) / 10))
    document.documentElement.style.setProperty('--uiz', String(z)); $('zv').textContent = `${Math.round(z * 100)}%`
    try { localStorage.setItem('artforge.zoom', String(z)) } catch { /* not remembered */ }
    dispatchEvent(new Event('resize'))   // canvases re-measure themselves
  }
  const cur = () => +getComputedStyle(document.documentElement).getPropertyValue('--uiz') || 1
  let saved = 1
  try { saved = +(localStorage.getItem('artforge.zoom') ?? 1) || 1 } catch { /* not available */ }
  set(saved)
  $('zout').addEventListener('click', () => set(cur() - 0.1))
  $('zin').addEventListener('click', () => set(cur() + 0.1))
  $('zv').addEventListener('click', () => set(1))
}

// ---------- helpers ----------
const sel = () => doc.selected
/** Run a mutation of the selection as one undo step. */
function act(f: (s: Shape[]) => Shape[] | void, min = 1) {
  const s = sel(); if (s.length < min) { $('smsg').textContent = `Select at least ${min} object${min === 1 ? '' : 's'}`; return }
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
/** Add the vectors of a .dxf or .svg drawing (selected), or say why it could not be read. */
function importDrawing(name: string, text: string) {
  let shapes: Shape[]
  try { shapes = /\.svg$/i.test(name) ? parseSvg(text) : parseDxf(text) }
  catch (e) { ed.onStatus(`Could not import ${name}: ${(e as Error).message}`); return }
  doc.checkpoint(); doc.add(shapes.map(s => ({ ...s, id: newId() }))); doc.emit(); ed.fit()
  ed.onStatus(`Imported ${name}: ${shapes.length} ${shapes.length === 1 ? 'vector' : 'vectors'}`)
}
$('file').addEventListener('change', async e => {
  const input = e.target as HTMLInputElement, f = input.files?.[0]; if (!f) return
  importDrawing(f.name, await f.text()); input.value = ''
})
$('demo').addEventListener('click', () => {
  doc.checkpoint()
  doc.add([rectShape({ x: 20, y: 20 }, { x: 100, y: 70 }), ellipseShape({ x: 140, y: 100 }, 20, 20), rectShape({ x: 40, y: 90 }, { x: 70, y: 120 })], false)
  doc.emit(); ed.fit()
})
$('exp').addEventListener('click', () => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([toDxf(doc.shapes)])); a.download = 'drawing.dxf'; a.click()
})

doc.onChange(syncPanel)
syncPanel(); const createPanel = mountCreatePanel(doc, ed); mountPathsPanel(doc, ed); onTextShow = mountTextPanel(doc, ed).show; onToolPanels = mountSeriesPanel(doc, ed).onTool; ed.fit()
// project files (.afg): open, save, new; after a load the page size inputs and the current colour follow the document
const pageInputs = () => {
  $<HTMLInputElement>('pgw').value = String(doc.page.w); $<HTMLInputElement>('pgh').value = String(doc.page.h); $<HTMLInputElement>('pgt').value = String(doc.page.t)
  $<HTMLSelectElement>('pxy').value = doc.page.xy ?? 'bl'; $<HTMLSelectElement>('pz0').value = doc.page.z0 ?? 'top'
  cur.innerHTML = `<i style="background:${doc.color || '#000'}"></i>`
}
const project = mountProject(doc, ed, { afterLoad: pageInputs, importDrawing })
void project
// window.artforge: scripting API on the same document (ui/api)
mountApi(doc, { afterPage: pageInputs, fit: () => ed.fit() })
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
