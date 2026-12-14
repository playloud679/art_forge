// Docs: docs/modules/ui/create-panel.md
import * as C from '../core/create'
import type { Doc } from '../core/doc'
import { mk, rotate } from '../core/ops'
import * as D from '../core/dims'
import type { Pt, Shape } from '../core/types'
import type { Editor, OpHit, OpTool, PlaceStep, Tool } from './editor'

type V = Record<string, number | boolean | string>
interface Field {
  id: string
  label: string | ((v: V) => string)
  kind?: 'num' | 'check' | 'select' | 'radio'
  unit?: string
  value: number | boolean | string | ((d: Doc) => number)
  options?: [string, string][]
  step?: number
  show?: (v: V) => boolean
}
interface Ctx { doc: Doc; ed: Editor; pts: Pt[] }
interface Result { shapes: Shape[]; mode: 'add' | 'replace'; note?: string; dims?: D.Dim[] }
interface Kind { id: string; label: string; title: string; help: string; group: 'forme' | 'selezione'; fields: Field[]; adds?: boolean; build: (v: V, c: Ctx) => Result | string }

const cx = (d: Doc) => d.page.w / 2, cy = (d: Doc) => d.page.h / 2
const n = (v: V, k: string) => Number(v[k])
const add = (...shapes: (Shape | null)[]): Result => ({ shapes: shapes.filter((s): s is Shape => !!s), mode: 'add' })
const needSel = (c: Ctx) => (c.doc.selected.length ? null : 'Select at least one vector')

const KINDS: Kind[] = [
  { id: 'rect', label: 'Rectangle / square', title: 'Create rectangle', help: 'Creates squares and rectangles. Set the size, the corner radius (also inverted), the centre point and the angle; Preview shows the dashed shape and Create adds it to the drawing.', group: 'forme', fields: [
    { id: 'type', label: 'Square or rectangle', kind: 'radio', value: 'rect', options: [['rect', 'Rectangle'], ['square', 'Square']] },
    { id: 'w', label: v => (v.type === 'square' ? 'Side' : 'Width'), value: 60 },
    { id: 'h', label: 'Height', value: 40, show: v => v.type !== 'square' },
    { id: 'radius', label: 'Corner radius', value: 0 },
    { id: 'invert', label: 'Inverted corners', kind: 'check', value: false },
    { id: 'cx', label: 'Centre X', value: cx }, { id: 'cy', label: 'Centre Y', value: cy },
    { id: 'ang', label: 'Angle', value: 0 },
  ], build: v => {
    const w = n(v, 'w'), h = v.type === 'square' ? w : n(v, 'h')
    if (!(w > 0 && h > 0)) return 'Width and height must be positive'
    // ArtCAM defines the rectangle by its centre and rotates it about that point.
    const c = { x: n(v, 'cx'), y: n(v, 'cy') }, a = n(v, 'ang'), corner = { x: c.x - w / 2, y: c.y - h / 2 }
    const st = a ? rotate([mk([corner], false)], c, (a * Math.PI) / 180)[0]!.pts[0]! : corner
    return { ...add(C.rectangle({ x: st.x, y: st.y, w, h, radius: n(v, 'radius'), invert: !!v.invert, angle: a })), dims: D.rectDims(st.x, st.y, w, h, n(v, 'radius'), a) }
  } },
  { id: 'circle', label: 'Circle', title: 'Create circle', help: 'Set the centre and the radius (or the diameter). Create adds the circle shown by the dashed line.', group: 'forme', fields: [
    { id: 'cx', label: 'Centre X', value: cx }, { id: 'cy', label: 'Centre Y', value: cy },
    { id: 'mode', label: 'Size', kind: 'select', value: 'r', options: [['r', 'Radius'], ['d', 'Diameter']] },
    { id: 'size', label: 'Value', value: 20 },
  ], build: v => {
    const r = v.mode === 'd' ? n(v, 'size') / 2 : n(v, 'size')
    return r > 0 ? { ...add(C.circle({ x: n(v, 'cx'), y: n(v, 'cy') }, r)), dims: D.circleDims({ x: n(v, 'cx'), y: n(v, 'cy') }, r) } : 'The size must be positive'
  } },
  { id: 'ellipse', label: 'Ellipse', title: 'Create ellipse', help: 'Set the centre, width, height and angle of the ellipse.', group: 'forme', fields: [
    { id: 'cx', label: 'Centre X', value: cx }, { id: 'cy', label: 'Centre Y', value: cy },
    { id: 'w', label: 'Width', value: 60 }, { id: 'h', label: 'Height', value: 30 }, { id: 'ang', label: 'Angle', value: 0 },
  ], build: v => (n(v, 'w') > 0 && n(v, 'h') > 0 ? { ...add(C.ellipse({ x: n(v, 'cx'), y: n(v, 'cy') }, n(v, 'w'), n(v, 'h'), n(v, 'ang'))), dims: D.ellipseDims({ x: n(v, 'cx'), y: n(v, 'cy') }, n(v, 'w'), n(v, 'h'), n(v, 'ang')) } : 'Width and height must be positive') },
  { id: 'polygon', label: 'Polygon', title: 'Create polygon', help: 'Number of sides (at least 3), radius, centre and angle. With angle 0 a corner points up.', group: 'forme', fields: [
    { id: 'cx', label: 'Centre X', value: cx }, { id: 'cy', label: 'Centre Y', value: cy },
    { id: 'r', label: 'Radius', value: 25 }, { id: 'sides', label: 'Sides', value: 6, step: 1 }, { id: 'ang', label: 'Angle', value: 0 },
  ], build: v => (n(v, 'sides') >= 3 && n(v, 'r') > 0 ? { ...add(C.polygon({ x: n(v, 'cx'), y: n(v, 'cy') }, n(v, 'r'), Math.round(n(v, 'sides')), n(v, 'ang'))), dims: D.polygonDims({ x: n(v, 'cx'), y: n(v, 'cy') }, n(v, 'r'), Math.round(n(v, 'sides')), n(v, 'ang')) } : 'At least 3 sides and a positive radius are needed') },
  { id: 'star', label: 'Star', title: 'Create star', help: 'Number of points (at least 3), outer and inner radius, centre and angle.', group: 'forme', fields: [
    { id: 'cx', label: 'Centre X', value: cx }, { id: 'cy', label: 'Centre Y', value: cy },
    { id: 'ro', label: 'Outer radius', value: 30 }, { id: 'ri', label: 'Inner radius', value: 13 },
    { id: 'pts', label: 'Points', value: 5, step: 1 }, { id: 'ang', label: 'Angle', value: 0 },
  ], build: v => (n(v, 'pts') >= 3 && n(v, 'ro') > 0 && n(v, 'ri') > 0 ? { ...add(C.star({ x: n(v, 'cx'), y: n(v, 'cy') }, n(v, 'ro'), n(v, 'ri'), Math.round(n(v, 'pts')), n(v, 'ang'))), dims: D.starDims({ x: n(v, 'cx'), y: n(v, 'cy') }, n(v, 'ro'), n(v, 'ri'), Math.round(n(v, 'pts')), n(v, 'ang')) } : 'At least 3 points and positive radii are needed') },
  { id: 'arc', label: 'Arc', title: 'Create arc', help: '«Centre - start - end» arc: the radius comes from the start point. «Start - end - point on the arc» arc: it goes through the three points.', group: 'forme', fields: [
    { id: 'type', label: 'Type', kind: 'select', value: 'swept', options: [['swept', 'Centre - Start - End'], ['fitted', 'Start - End - Point on the arc']] },
    { id: 'cx', label: 'Centre X', value: cx, show: v => v.type === 'swept' }, { id: 'cy', label: 'Centre Y', value: cy, show: v => v.type === 'swept' },
    { id: 'sx', label: 'Start X', value: d => cx(d) + 25 }, { id: 'sy', label: 'Start Y', value: cy },
    { id: 'ex', label: 'End X', value: cx }, { id: 'ey', label: 'End Y', value: d => cy(d) + 25 },
    { id: 'mx', label: 'Point X', value: d => cx(d) + 17.7, show: v => v.type === 'fitted' }, { id: 'my', label: 'Point Y', value: d => cy(d) + 17.7, show: v => v.type === 'fitted' },
    { id: 'cw', label: 'Clockwise', kind: 'check', value: false, show: v => v.type === 'swept' },
  ], build: v => {
    const r = v.type === 'swept'
      ? C.arcSwept({ x: n(v, 'cx'), y: n(v, 'cy') }, { x: n(v, 'sx'), y: n(v, 'sy') }, { x: n(v, 'ex'), y: n(v, 'ey') }, !!v.cw)
      : C.arcFitted({ x: n(v, 'sx'), y: n(v, 'sy') }, { x: n(v, 'ex'), y: n(v, 'ey') }, { x: n(v, 'mx'), y: n(v, 'my') })
    if (!r) return v.type === 'swept' ? 'The start point is the centre' : 'The three points are aligned: there is no arc'
    return { ...add(r.shape), note: `Radius ${r.radius.toFixed(3)} · angle ${Math.abs(r.sweepDeg).toFixed(2)}°`, dims: D.arcDims(r.centre, { x: n(v, 'sx'), y: n(v, 'sy') }, r.radius, r.sweepDeg) }
  } },
  { id: 'polyline', label: 'Polyline (point by point)', title: 'Create polyline', help: 'Type the next point as coordinates, angle plus length or increments, then press Add point. Create finishes the line.', group: 'forme', adds: true, fields: [
    { id: 'mode', label: 'Next point', kind: 'select', value: 'abs', options: [['abs', 'Coordinates X, Y'], ['polar', 'Angle + length'], ['delta', 'Increments ΔX, ΔY']] },
    { id: 'a', label: v => (v.mode === 'polar' ? 'Angle' : v.mode === 'delta' ? 'ΔX' : 'X'), value: 0 },
    { id: 'b', label: v => (v.mode === 'polar' ? 'Length' : v.mode === 'delta' ? 'ΔY' : 'Y'), value: 0 },
    { id: 'closed', label: 'Close the shape', kind: 'check', value: false },
  ], build: (v, c) => (c.pts.length >= 2 ? { ...add(C.polylineShape(c.pts, !!v.closed && c.pts.length > 2)), note: `${c.pts.length} points`, dims: D.polylineDims(c.pts) } : 'Add at least 2 points') },

  { id: 'fillet', label: 'Fillet', title: 'Fillet', help: 'Rounds the corners of the selected vectors with the given radius. Corners too short for the radius are skipped.', group: 'selezione', fields: [
    { id: 'r', label: 'Radius', value: 5 },
    { id: 'node', label: 'Only the chosen node (node tool)', kind: 'check', value: false },
  ], build: (v, c) => {
    const e = needSel(c); if (e) return e
    if (n(v, 'r') <= 0) return 'The radius must be positive'
    const node = c.ed.getSelNode()
    let skipped = 0, done = 0
    const shapes = c.doc.selected.map(s => {
      const only = v.node && node && node.sid === s.id ? [node.idx] : v.node ? [] : undefined
      const r = C.fillet(s, n(v, 'r'), only); skipped += r.skipped; done += r.shape.pts.length !== s.pts.length ? 1 : 0
      return r.shape
    })
    return { shapes, mode: 'replace', note: skipped ? `${skipped} corners skipped: radius too large for the edges` : done ? undefined : 'No corner to fillet' }
  } },
  { id: 'chamfer', label: 'Chamfer', title: 'Chamfer', help: 'Cuts the corners of the selected vectors with a straight segment: one distance along each side (with the second at zero they are equal). Corners too short are skipped.', group: 'selezione', fields: [
    { id: 'd1', label: 'Distance', value: 5 },
    { id: 'd2', label: 'Second distance (0 = same)', value: 0 },
    { id: 'node', label: 'Only the chosen node (node tool)', kind: 'check', value: false },
  ], build: (v, c) => {
    const e = needSel(c); if (e) return e
    if (n(v, 'd1') <= 0 || n(v, 'd2') < 0) return 'The distances must be positive'
    const d2 = n(v, 'd2') || n(v, 'd1'), node = c.ed.getSelNode()
    let skipped = 0, done = 0
    const shapes = c.doc.selected.map(s => {
      const only = v.node && node && node.sid === s.id ? [node.idx] : v.node ? [] : undefined
      const r = C.chamfer(s, n(v, 'd1'), d2, only); skipped += r.skipped; done += r.shape.pts.length !== s.pts.length ? 1 : 0
      return r.shape
    })
    return { shapes, mode: 'replace', note: skipped ? `${skipped} corners skipped: distance too large for the edges` : done ? undefined : 'No corner to chamfer' }
  } },
  { id: 'offset', label: 'Offset vectors', title: 'Offset vectors', help: 'Creates new vectors at a given distance from the selected ones: inwards, outwards or on both sides, with round, chamfered or sharp corners.', group: 'selezione', fields: [
    { id: 'd', label: 'Distance', value: 3 },
    { id: 'dir', label: 'Direction', kind: 'select', value: 'side', options: [['side', 'Side of the click'], ['in', 'Inwards'], ['out', 'Outwards'], ['both', 'Both sides (ridge)']] },
    { id: 'corner', label: 'Corners', kind: 'select', value: 'round', options: [['round', 'Round'], ['chamfer', 'Chamfered'], ['sharp', 'Sharp']] },
    { id: 'max', label: 'Max sharp distance', value: 10, show: v => v.corner === 'sharp' },
  ], build: (v, c) => {
    const e = needSel(c); if (e) return e
    if (n(v, 'd') <= 0) return 'The distance must be positive'
    const out = C.offsetVectors(c.doc.selected, n(v, 'd'), (v.dir === 'side' ? 'out' : v.dir) as C.OffsetDir, v.corner as C.OffsetCorner, n(v, 'max'))   // 'side' only means something when clicking a figure
    return out.length ? { ...add(...out), note: c.doc.selected.some(s => !s.closed) ? 'Open vectors give a contour on both sides' : undefined } : 'Empty offset: distance too large'
  } },
  { id: 'border', label: 'Create border', title: 'Create border', help: 'Creates a rectangle around the selection’s bounding box, with the given gap in X and Y.', group: 'selezione', fields: [
    { id: 'gx', label: 'Gap in X', value: 5 }, { id: 'gy', label: 'Gap in Y', value: 5 },
  ], build: (v, c) => (needSel(c) ?? (() => { const b = C.createBorder(c.doc.selected, n(v, 'gx'), n(v, 'gy')); return { ...add(b), dims: b ? D.bboxDims([b]) : [] } })()) },
  { id: 'toshapes', label: 'Convert to shapes', title: 'Convert to shapes', help: 'Converts the selected vectors to circles or rectangles, with the original size or the given one.', group: 'selezione', fields: [
    { id: 'to', label: 'To', kind: 'select', value: 'circles', options: [['circles', 'Circles'], ['rects', 'Rectangles']] },
    { id: 'from', label: 'Size', kind: 'select', value: 'orig', options: [['orig', 'From the original'], ['spec', 'Specified']] },
    { id: 'dia', label: 'Diameter', value: 10, show: v => v.to === 'circles' && v.from === 'spec' },
    { id: 'w', label: 'Width', value: 10, show: v => v.to === 'rects' && v.from === 'spec' },
    { id: 'h', label: 'Height', value: 10, show: v => v.to === 'rects' && v.from === 'spec' },
  ], build: (v, c) => {
    const e = needSel(c); if (e) return e
    const spec = v.from === 'spec'
    const shapes = v.to === 'circles' ? C.toCircles(c.doc.selected, spec ? n(v, 'dia') : undefined) : C.toRectangles(c.doc.selected, spec ? n(v, 'w') : undefined, spec ? n(v, 'h') : undefined)
    return { shapes, mode: 'replace' }
  } },
]

for (const k of KINDS) for (const f of k.fields) {
  if (f.kind === undefined && !f.unit) f.unit = f.id === 'ang' ? '°' : ['sides', 'pts', 'a', 'b'].includes(f.id) ? undefined : 'mm'
}

/** "Create 2D object" panel: parameter form → dashed preview → Create / Close, as in ArtCAM's Geometry sidebar. */
export function mountCreatePanel(doc: Doc, ed: Editor) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const sel = $<HTMLSelectElement>('ckind'), box = $('cfields'), msg = $('cmsg'), addRow = $('cadd')
  const store: Record<string, V> = {}
  const pts: Pt[] = []
  /** Shapes defined by a centre: they are inserted where the user clicks, never at an arbitrary default position. */
  const POS_KINDS = new Set(['rect', 'circle', 'ellipse', 'polygon', 'star'])
  let positioned = false
  let kind = KINDS[0]!, previewOn = false   // nothing is previewed until a drawing tool or Preview asks for it

  for (const g of [['forme', 'Shapes'], ['selezione', 'On selected vectors']] as const) {
    const og = document.createElement('optgroup'); og.label = g[1]
    for (const k of KINDS.filter(k => k.group === g[0])) { const o = document.createElement('option'); o.value = k.id; o.textContent = k.label; og.append(o) }
    sel.append(og)
  }
  const values = (): V => (store[kind.id] ??= Object.fromEntries(kind.fields.map(f => [f.id, typeof f.value === 'function' ? f.value(doc) : f.value])))

  // Mouse drawing uses this panel's settings (sides, star points and radii, corner radius): one place to set them.
  const fieldOf = (k: string, f: string): number => {
    const v = store[k]?.[f]; if (v !== undefined) return Number(v)
    const d = KINDS.find(x => x.id === k)!.fields.find(x => x.id === f)!.value
    return Number(typeof d === 'function' ? d(doc) : d)
  }
  function syncMouse() {
    ed.polySides = Math.max(3, Math.round(fieldOf('polygon', 'sides')))
    ed.starPoints = Math.max(3, Math.round(fieldOf('star', 'pts')))
    const ro = fieldOf('star', 'ro'), ri = fieldOf('star', 'ri')
    ed.starRatio = ro > 0 && ri > 0 ? Math.min(0.95, Math.max(0.05, ri / ro)) : 0.45
    ed.cornerRadius = fieldOf('rect', 'radius')
  }
  syncMouse()

  function build() {
    const v = values()
    box.replaceChildren()
    for (const f of kind.fields) {
      if (f.show && !f.show(v)) continue
      const l = document.createElement('label')
      const text = typeof f.label === 'function' ? f.label(v) : f.label
      if (f.kind === 'radio') {
        const wrap = document.createElement('div'); wrap.append(text)
        const grp = document.createElement('div'); grp.className = 'rad'
        for (const [val, t] of f.options!) {
          const rl = document.createElement('label'), ri = document.createElement('input')
          ri.type = 'radio'; ri.name = 'r_' + kind.id + f.id; ri.checked = v[f.id] === val
          ri.addEventListener('change', () => { v[f.id] = val; previewOn = true; build(); refresh() })
          rl.append(ri, t); grp.append(rl)
        }
        wrap.append(grp); box.append(wrap); continue
      }
      l.append(text)
      if (f.unit) l.classList.add('u')
      let inp: HTMLInputElement | HTMLSelectElement
      if (f.kind === 'select') {
        inp = document.createElement('select')
        for (const [val, text] of f.options!) { const o = document.createElement('option'); o.value = val; o.textContent = text; inp.append(o) }
        inp.value = String(v[f.id])
      } else if (f.kind === 'check') {
        inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = !!v[f.id]; l.prepend(inp)
      } else {
        inp = document.createElement('input'); inp.type = 'number'; inp.step = String(f.step ?? 'any'); inp.value = String(+Number(v[f.id]).toFixed(4)); inp.dataset.f = f.id
      }
      inp.addEventListener('input', () => {
        v[f.id] = f.kind === 'check' ? (inp as HTMLInputElement).checked : f.kind === 'select' ? inp.value : parseFloat(inp.value) || 0
        previewOn = true
        if (f.id === 'cx' || f.id === 'cy') positioned = true   // typing the centre is an explicit position too
        if (f.kind === 'select' || f.kind === 'check') build()   // labels / visible fields may change
        syncMouse(); refresh()
      })
      inp.addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); create() } })
      if (f.kind !== 'check') l.append(inp)
      if (f.unit && f.kind === undefined) { const u = document.createElement('span'); u.textContent = f.unit === '°' ? 'deg' : f.unit; l.append(u) }
      box.append(l)
    }
    addRow.style.display = kind.adds ? '' : 'none'
  }

  const title = $('ctitle'), help = $('chelp')
  $('chelpbar').addEventListener('click', () => { help.hidden = !help.hidden })
  function head() { title.textContent = kind.title; help.textContent = kind.help }

  function result(): Result | string { return kind.build(values(), { doc, ed, pts }) }

  function refresh() {
    if (!previewOn) { ed.preview = []; ed.previewDims = []; msg.textContent = ''; ed.render(); return }
    const r = result()
    if (typeof r === 'string') { ed.preview = []; ed.previewDims = []; msg.textContent = r }
    else { ed.preview = r.shapes; ed.previewDims = r.dims ?? []; msg.textContent = r.note ?? '' }
    ed.render()
  }

  function create() {
    if (POS_KINDS.has(kind.id) && !positioned) { msg.textContent = 'Click the drawing to choose where to insert it (or type the centre).'; return }
    const r = result()
    if (typeof r === 'string') { msg.textContent = r; return }
    doc.checkpoint()
    if (r.mode === 'add') doc.add(r.shapes); else doc.replaceSelected(r.shapes)
    ed.setCreated(r.shapes, r.dims ?? [])
    if (kind.adds) { pts.length = 0 }
    if (kind.group === 'selezione' || kind.adds) previewOn = false
    ed.preview = []; ed.previewDims = []
    doc.emit()
    msg.textContent = r.note ?? 'Created'
  }
  function close() { previewOn = false; pts.length = 0; ed.preview = []; ed.previewDims = []; msg.textContent = ''; ed.render() }

  sel.addEventListener('change', () => { kind = KINDS.find(k => k.id === sel.value)!; pts.length = 0; positioned = false; previewOn = true; head(); build(); refresh() })
  $('cprev').addEventListener('click', () => { previewOn = true; refresh() })
  $('ccreate').addEventListener('click', create)
  $('cclose').addEventListener('click', close)
  $('cpush').addEventListener('click', () => {
    const v = values(), prev = pts[pts.length - 1] ?? { x: 0, y: 0 }
    pts.push(C.nextPoint(prev, v.mode as 'abs' | 'polar' | 'delta', n(v, 'a'), n(v, 'b')))
    previewOn = true; refresh()
  })
  $('cpop').addEventListener('click', () => { pts.pop(); refresh() })
  doc.onChange(() => { if (previewOn && kind.group === 'selezione') refresh() })

  /** Drawing tool → the form it creates (the centre rectangle uses the same centre-based form). */
  const OP_TOOLS = new Set<Tool>(['fillet', 'chamfer', 'offset'])
  const TOOL_KIND: Partial<Record<Tool, string>> = { fillet: 'fillet', chamfer: 'chamfer', offset: 'offset', rect: 'rect', rectc: 'rect', circle: 'circle', ellipse: 'ellipse', polygon: 'polygon', star: 'star', arc: 'arc', polyline: 'polyline' }

  /**
   * Called when the user picks a tool icon: the panel switches to that shape and shows its preview, so Create acts on it.
   * Selection / node tools clear the preview instead of leaving a stale shape on the page.
   */
  function forTool(t: Tool) {
    const id = TOOL_KIND[t]
    if (!id) { previewOn = false; refresh(); return }
    document.querySelector<HTMLElement>('#tabs [data-t=assist]')?.click()   // make sure the panel is on screen
    ;($('csec') as HTMLDetailsElement).open = true
    kind = KINDS.find(k => k.id === id)!; sel.value = id
    pts.length = 0; positioned = false; previewOn = false; head(); build(); refresh()   // no ghost shape until the position is clicked
    if (POS_KINDS.has(id)) msg.textContent = 'Click the drawing to insert it at that point.'
    if (t === 'fillet') msg.textContent = 'Click a corner to fillet it with the given radius.'
    if (t === 'chamfer') msg.textContent = 'Click a corner to chamfer it with the given distances.'
    if (t === 'offset') msg.textContent = 'Click a shape: inside for the inward offset, outside (near the edge) for the outward one.'
  }

  const syncPos = (v: V) => {
    for (const id of ['cx', 'cy']) { const el = box.querySelector<HTMLInputElement>(`[data-f=${id}]`); if (el) el.value = String(+Number(v[id]).toFixed(4)) }
  }
  /**
   * The cursor is over the page before the insertion click: nothing is previewed, only the crosshair cursor shows
   * where it will land. The shape appears once the position is fixed and its measures are being given.
   */
  function hover(_p: Pt | null) {
    if (!POS_KINDS.has(kind.id)) return
    if (ed.preview.length || ed.previewDims.length) { ed.preview = []; ed.previewDims = []; ed.render() }
  }
  /** The measures to ask for after the insertion click, in order; the angle comes last, only for shapes that have one. */
  function plan(): PlaceStep[] {
    const v = values()
    const W: PlaceStep = { field: 'w', label: 'W', unit: 'mm', name: 'width', measure: 'dx2' }
    const H: PlaceStep = { field: 'h', label: 'H', unit: 'mm', name: 'height', measure: 'dy2' }
    const ANG: PlaceStep = { field: 'ang', label: '∠', unit: '°', name: 'angle', measure: 'angle' }
    switch (kind.id) {
      case 'rect': return v.type === 'square' ? [{ ...W, name: 'side' }, ANG] : [W, H, ANG]
      case 'ellipse': return [W, H, ANG]
      case 'circle': return [{ field: 'size', label: v.mode === 'd' ? 'Ø' : 'R', unit: 'mm', name: v.mode === 'd' ? 'diameter' : 'radius', measure: 'dist', scale: v.mode === 'd' ? 2 : 1 }]
      case 'polygon': return [{ field: 'r', label: 'R', unit: 'mm', name: 'radius', measure: 'dist' }, { ...ANG, measure: 'angleUp' }]
      case 'star': return [{ field: 'ro', label: 'Ro', unit: 'mm', name: 'outer radius', measure: 'dist' }, { field: 'ri', label: 'Ri', unit: 'mm', name: 'inner radius', measure: 'dist' }, { ...ANG, measure: 'angleUp' }]
      default: return []
    }
  }
  /** Fill panel fields as the user fixes them with clicks; the preview follows. */
  function set(vals: Record<string, number>) {
    const v = values()
    for (const [id, x] of Object.entries(vals)) { v[id] = x; if (id === 'cx' || id === 'cy') positioned = true }
    for (const id of Object.keys(vals)) { const el = box.querySelector<HTMLInputElement>(`[data-f=${id}]`); if (el) el.value = String(+Number(v[id]).toFixed(4)) }
    previewOn = true; refresh()
  }

  // ---- click-to-edit tools: what the cursor is over → preview, click → apply ----
  type OpOutcome = { replace?: Shape; add?: Shape[]; done: string } | string
  function opOutcome(t: OpTool, hit: OpHit): OpOutcome {
    const s = doc.shapes.find(x => x.id === hit.shapeId); if (!s) return 'Shape not found'
    const v = values()
    if (t === 'offset') {
      if (n(v, 'd') <= 0) return 'The distance must be positive'
      const dir = (v.dir === 'side' ? hit.side ?? 'out' : v.dir) as C.OffsetDir
      const out = C.offsetVectors([s], n(v, 'd'), dir, v.corner as C.OffsetCorner, n(v, 'max'))
      return out.length ? { add: out, done: out.length === 1 ? 'Offset created' : `${out.length} contours created` } : 'Empty offset: distance too large'
    }
    if (hit.node === undefined) return 'Click a corner'
    if (t === 'fillet') {
      if (n(v, 'r') <= 0) return 'The radius must be positive'
      const r = C.fillet(s, n(v, 'r'), [hit.node])
      return r.shape.pts.length !== s.pts.length ? { replace: r.shape, done: 'Corner filleted' } : r.skipped ? 'Radius too large for this corner' : 'There is no corner to fillet here'
    }
    if (n(v, 'd1') <= 0 || n(v, 'd2') < 0) return 'The distances must be positive'
    const r = C.chamfer(s, n(v, 'd1'), n(v, 'd2') || n(v, 'd1'), [hit.node])
    return r.shape.pts.length !== s.pts.length ? { replace: r.shape, done: 'Corner chamfered' } : r.skipped ? 'Distance too large for this corner' : 'There is no corner to chamfer here'
  }
  function opPreview(t: OpTool, hit: OpHit | null) {
    if (!hit) { ed.preview = []; ed.previewDims = []; ed.render(); return }
    const r = opOutcome(t, hit)
    if (typeof r === 'string') { ed.preview = []; msg.textContent = r } else { ed.preview = r.replace ? [r.replace] : r.add ?? []; msg.textContent = '' }
    ed.previewDims = []
  }
  function opApply(t: OpTool, hit: OpHit) {
    const r = opOutcome(t, hit)
    if (typeof r === 'string') { msg.textContent = r; return }
    doc.checkpoint()
    if (r.replace) { doc.shapes = doc.shapes.map(x => (x.id === r.replace!.id ? r.replace! : x)); doc.selection = [r.replace.id] } else doc.add(r.add!)
    ed.preview = []; ed.previewDims = []
    doc.emit(); msg.textContent = r.done
  }

  head(); build(); refresh()
  return { forTool, hover, plan, set, commit: create, opPreview, opApply }
}
