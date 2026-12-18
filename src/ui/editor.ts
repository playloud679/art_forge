// Docs: docs/modules/ui/editor.md
import { Doc } from '../core/doc'
import { bboxOf, bboxOfPts, centerOf, clone, crossingsNear, distToSegment, move, newId, pointInPoly, rotate, scale, mk, type BBox } from '../core/ops'
import { arcFitted, circle, ellipse, polygon, rectangle, star } from '../core/create'
import { inFace, type Face } from '../core/faces'
import { boxTarget, centerBox, polarTarget, roundStep } from '../core/entry'
import { DataEntry, type EntryField } from './entry'
import { arcDims, bboxDims, circleDims, dimValue, editable, editDim, ellipseDims, f as fmtDim, polygonDims, polylineDims, rectDims, starDims, type Dim } from '../core/dims'
import type { Move, Pt, Shape } from '../core/types'
import { toolAt, type Sim } from '../core/sim'
import { originOf } from '../core/toolpaths'

export type Tool = 'select' | 'node' | 'polyline' | 'rect' | 'rectc' | 'circle' | 'ellipse' | 'polygon' | 'star' | 'arc' | 'fillet' | 'chamfer' | 'offset' | 'move'
type Drag =
  | { m: 'move'; start: Pt; orig: Shape[]; ob: BBox }
  | { m: 'scale'; anchor: Pt; handle: Pt; orig: Shape[]; hx: number; hy: number }
  | { m: 'rotate'; c: Pt; a0: number; orig: Shape[] }
  | { m: 'marquee'; a: Pt; b: Pt; add: boolean }
  | { m: 'draw'; a: Pt; b: Pt }
  | { m: 'node'; sid: number; idx: number }
  | { m: 'pan'; sx: number; sy: number; ox: number; oy: number }

interface Marker { p: Pt; kind: 'endpoint' | 'midpoint' | 'center' | 'intersection' | 'nearest' | 'grid' }
interface Guide { axis: 'x' | 'y'; v: number }

/** One measure asked for after the insertion click: which panel field it fills and how the mouse defines it. */
/** Click-to-edit tools: fillet / chamfer act on the corner under the cursor, offset on the figure (and the side) under it. */
export type OpTool = 'fillet' | 'chamfer' | 'offset'
export interface OpHit { shapeId: number; node?: number; side?: 'in' | 'out' | 'both' }
export interface OpApi { preview(t: OpTool, hit: OpHit | null): void; apply(t: OpTool, hit: OpHit): void }
const OP_TOOLS = new Set<Tool>(['fillet', 'chamfer', 'offset'])

/** Choosing which areas formed by overlapping figures a toolpath works on. */
export interface AreaPick { faces: Face[]; chosen: Set<number>; active: number }

export interface PlaceStep {
  field: string; label: string; unit: string; name: string
  /** dx2/dy2: full width/height from the centre; dist: distance from the centre (radius); angle: direction of the mouse; angleUp: same, 0 = pointing up. */
  measure: 'dx2' | 'dy2' | 'dist' | 'angle' | 'angleUp'
  scale?: number
}
export interface PlaceApi {
  plan(tool: Tool): PlaceStep[]
  set(values: Record<string, number>): void
  commit(): void
  hover(p: Pt | null): void
}

const HANDLE_PX = 6, SNAP_PX = 10, GUIDE_PX = 6, RULER_PX = 20
const MARKER_LABEL = { endpoint: 'Endpoint', midpoint: 'Midpoint', center: 'Centre', intersection: 'Intersection', nearest: 'On line', grid: '' } as const

export class Editor {
  tool: Tool = 'select'
  scale = 3; ox = 40; oy = 0
  /** Grid spacing in mm. Shapes inserted with a click land on this grid (1 mm by default), whether or not the grid is shown. */
  grid = 1
  /** Coordinates move in steps of this many mm (0 = free). Replaces the old rigid snap to the visible grid, which is now opt-in. */
  step = 0.1
  /** Segment and radius angles are rounded to this many degrees (0 = free); lengths use `step`. */
  angleStep = 1
  showGrid = false
  /** Tools whose click inserts the shape defined in the "Crea oggetto 2D" panel at the clicked (grid-snapped) point. */
  placeTools = new Set<Tool>()
  placeApi: PlaceApi | null = null
  areaPick: AreaPick | null = null
  opApi: OpApi | null = null
  private opHover: OpHit | null = null
  onAreaChange: (chosen: number[]) => void = () => {}
  onAreaExit: () => void = () => {}
  /** Stepwise insertion: click 1 = position, then one click per measure (and one for the angle, if the shape has it). */
  private place: { centre: Pt; i: number; plan: PlaceStep[]; val: number } | null = null
  private downRaw: Pt = { x: 0, y: 0 }
  private downAlt = false
  snapGrid = false; snapPoints = true; snapGuides = true; snapAngles = true
  entry: DataEntry
  private armed: { a: Pt } | null = null
  private downPx: { x: number; y: number } | null = null
  private tgt: { p: Pt; fields: EntryField[] } | null = null
  private angleGuide: { from: Pt; axis: 'h' | 'v' } | null = null
  private lastShift = false
  /** A secondary operation (series, move) is under way: the selection shows only its outline — no handles, no quotes — and cannot be scaled or rotated by its handles. */
  secondaryOp = false
  /** Move tool: how many copies to leave along the move vector (0 = move the selection itself). */
  moveCopies = 0
  /** One-shot point pick (e.g. the centre of a circular array): the next click, snapped, goes to this callback. */
  private pick: ((p: Pt) => void) | null = null
  private pickMove: ((p: Pt) => void) | null = null
  private pickCancel: (() => void) | null = null
  private focusNext = false
  polySides = 6
  starPoints = 5
  starRatio = 0.45
  cornerRadius = 0
  preview: Shape[] = []
  /** The preview is drawn solid when it is this very array (the text panel's, to judge the lettering); any other preview stays dashed. */
  solidPreview: Shape[] | null = null
  previewDims: Dim[] = []
  showDims = true
  private created: { ids: number[]; sig: string; dims: Dim[] } | null = null
  /** Quotes drawn last that describe the selection (creation quotes or overall size), with their label boxes in canvas px — double click one to type a new value. */
  private dimHits: { dims: Dim[]; i: number; x0: number; y0: number; x1: number; y1: number }[] = []
  private qedit: HTMLElement | null = null
  pathProvider: () => { moves: Move[]; selected: boolean }[] = () => []
  /** Draw toolpaths and the simulation (the paths panel turns it off outside the Toolpaths tab). */
  showPaths = true
  /** Simulation shown on the canvas: the material removed up to `time` and the tool at that moment (set by the paths panel). */
  sim: { s: Sim; time: number } | null = null
  /** Return true when the Delete key was consumed elsewhere (e.g. to delete toolpaths). */
  onDeleteKey: () => boolean = () => false
  onTool: (t: Tool) => void = () => {}
  onStatus: (s: string) => void = () => {}
  onCoords: (c: { x: number; y: number; size: { w: number; h: number } | null }) => void = () => {}

  private ctx: CanvasRenderingContext2D
  private drag: Drag | null = null
  private poly: Pt[] = []
  private cursor: Pt = { x: 0, y: 0 }
  private marker: Marker | null = null
  private guides: Guide[] = []
  private selNode: { sid: number; idx: number } | null = null
  private space = false

  constructor(public cv: HTMLCanvasElement, public doc: Doc) {
    this.ctx = cv.getContext('2d')!
    this.entry = new DataEntry(cv.parentElement!, { onChange: () => { this.placeRecalc(); this.render() }, onEnter: () => this.entryEnter(), onEscape: () => this.escape() })
    cv.addEventListener('pointerdown', e => this.down(e))
    cv.addEventListener('pointermove', e => this.moveEv(e))
    cv.addEventListener('pointerup', e => this.up(e))
    cv.addEventListener('dblclick', e => this.dbl(e))
    cv.addEventListener('pointerleave', () => {
      if (OP_TOOLS.has(this.tool)) { this.opHover = null; this.opApi?.preview(this.tool as OpTool, null); this.render() } // only an insertion tool's hover preview goes away; a series preview must stay while the user edits its fields
      if (!this.drag && !this.place && this.placeTools.has(this.tool) && !this.secondaryOp) this.placeApi?.hover(null) })
    cv.addEventListener('contextmenu', e => e.preventDefault())
    cv.addEventListener('wheel', e => this.wheel(e), { passive: false })
    addEventListener('keydown', e => this.key(e))
    addEventListener('keyup', e => { if (e.code === 'Space') this.space = false })
    addEventListener('resize', () => this.render())
    doc.onChange(() => this.render())
  }

  // ---------- coordinates ----------
  w2s(p: Pt): Pt { return { x: p.x * this.scale + this.ox, y: this.oy - p.y * this.scale } }
  s2w(x: number, y: number): Pt { return { x: (x - this.ox) / this.scale, y: (this.oy - y) / this.scale } }
  private ev(e: PointerEvent | MouseEvent): Pt {
    const r = this.cv.getBoundingClientRect()
    return this.s2w(e.clientX - r.left, e.clientY - r.top)
  }
  private px(n: number) { return n / this.scale }

  fit() {
    const r = this.cv.getBoundingClientRect()
    const b = bboxOf(this.doc.shapes) ?? { x0: 0, y0: 0, x1: this.doc.page.w, y1: this.doc.page.h }
    const pg = { x0: Math.min(0, b.x0), y0: Math.min(0, b.y0), x1: Math.max(this.doc.page.w, b.x1), y1: Math.max(this.doc.page.h, b.y1) }
    this.scale = 0.88 * Math.min(r.width / (pg.x1 - pg.x0 || 1), r.height / (pg.y1 - pg.y0 || 1))
    this.ox = (r.width - (pg.x1 - pg.x0) * this.scale) / 2 - pg.x0 * this.scale
    this.oy = r.height - (r.height - (pg.y1 - pg.y0) * this.scale) / 2 + pg.y0 * this.scale
    this.render()
  }
  getSelNode() { return this.selNode }

  /** Keep the creation quotes on screen for as long as the new shapes are selected and untouched. */
  setCreated(shapes: Shape[], dims: Dim[]) {
    this.created = dims.length ? { ids: shapes.map(s => s.id), sig: this.sig(shapes.map(s => s.id)), dims } : null
  }
  private sig(ids: number[]) {
    return ids.map(id => { const s = this.doc.shapes.find(q => q.id === id); return s ? `${s.pts.length}:${s.pts.reduce((a, p) => a + p.x, 0).toFixed(4)}:${s.pts.reduce((a, p) => a + p.y, 0).toFixed(4)}` : '-' }).join('|')
  }

  /** Quotes for whatever is being created, previewed or selected right now. */
  private liveDims(): Dim[] {
    if (!this.showDims || this.secondaryOp) return []
    if (this.drawState()) return []   // while drawing, the on-canvas fields show the live lengths and angle
    if (this.tool === 'polyline' && this.poly.length) {
      // finished segments keep their length; the live one has its fields, plus an angle arc
      const live = this.cursorSnapped(), last = this.poly[this.poly.length - 1]!
      const out = polylineDims(this.poly)
      if (Math.hypot(live.x - last.x, live.y - last.y) > 0) out.push({ t: 'ang', c: last, a0: 0, sweep: Math.atan2(live.y - last.y, live.x - last.x), text: '' })
      return out
    }
    if (this.tool === 'arc' && this.poly.length) {
      const c = this.cursorSnapped(), r = this.poly.length === 2 ? arcFitted(this.poly[0]!, this.poly[1]!, c) : null
      return r ? arcDims(r.centre, this.poly[0]!, r.radius, r.sweepDeg) : polylineDims([...this.poly, c])
    }
    if (this.preview.length && this.previewDims.length) return this.previewDims
    const cr = this.created
    if (cr && cr.ids.every(i => this.doc.selection.includes(i)) && this.sig(cr.ids) === cr.sig) return cr.dims
    if (this.tool === 'select' && this.doc.selection.length) return bboxDims(this.doc.selected)
    return []
  }

  private drawnDims(a: Pt, b: Pt): Dim[] {
    const r = Math.hypot(b.x - a.x, b.y - a.y), ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI - 90
    switch (this.tool) {
      case 'rect': return rectDims(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y), this.cornerRadius)
      case 'rectc': return rectDims(a.x - Math.abs(b.x - a.x), a.y - Math.abs(b.y - a.y), 2 * Math.abs(b.x - a.x), 2 * Math.abs(b.y - a.y), this.cornerRadius)
      case 'ellipse': return ellipseDims({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, Math.abs(b.x - a.x), Math.abs(b.y - a.y))
      case 'circle': return circleDims(a, r)
      case 'polygon': return polygonDims(a, r, this.polySides, ang)
      case 'star': return starDims(a, r, r * this.starRatio, this.starPoints, ang)
      default: return []
    }
  }

  private drawDims(dims: Dim[], editableSet: boolean) {
    const ctx = this.ctx, col = this.css('--dim'), bg = this.css('--page')
    this.dimHits = []
    let di = 0
    ctx.save(); ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1; ctx.font = '11.5px Arial, Helvetica, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    const label = (x: number, y: number, text: string) => {
      const w = ctx.measureText(text).width + 8
      if (editableSet && editable(dims[di]!)) this.dimHits.push({ dims, i: di, x0: x - w / 2, y0: y - 9, x1: x + w / 2, y1: y + 9 })
      ctx.globalAlpha = 0.92; ctx.fillStyle = bg; ctx.fillRect(x - w / 2, y - 9, w, 18); ctx.globalAlpha = 1
      ctx.fillStyle = '#000'; ctx.fillText(text, x, y)      // numbers in black, lines in grey
    }
    const arrow = (x: number, y: number, dx: number, dy: number) => {
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - dx * 7 + dy * 3, y - dy * 7 - dx * 3); ctx.lineTo(x - dx * 7 - dy * 3, y - dy * 7 + dx * 3); ctx.closePath(); ctx.fill()
    }
    for (; di < dims.length; di++) {
      const d = dims[di]!
      if (d.t === 'lin') {
        const A = this.w2s(d.a), B = this.w2s(d.b), len = Math.hypot(B.x - A.x, B.y - A.y)
        if (len < 6) continue
        const ux = (B.x - A.x) / len, uy = (B.y - A.y) / len, nx = uy, ny = -ux
        const A2 = { x: A.x + nx * d.off, y: A.y + ny * d.off }, B2 = { x: B.x + nx * d.off, y: B.y + ny * d.off }
        const ext = Math.sign(d.off) * 5
        ctx.beginPath()
        ctx.moveTo(A.x, A.y); ctx.lineTo(A2.x + nx * ext, A2.y + ny * ext)
        ctx.moveTo(B.x, B.y); ctx.lineTo(B2.x + nx * ext, B2.y + ny * ext)
        ctx.moveTo(A2.x, A2.y); ctx.lineTo(B2.x, B2.y); ctx.stroke()
        arrow(A2.x, A2.y, -ux, -uy); arrow(B2.x, B2.y, ux, uy)
        label((A2.x + B2.x) / 2, (A2.y + B2.y) / 2, d.text)
      } else if (d.t === 'rad') {
        const C = this.w2s(d.c), P = this.w2s(d.p), len = Math.hypot(P.x - C.x, P.y - C.y)
        if (len < 4) continue
        const ux = (P.x - C.x) / len, uy = (P.y - C.y) / len
        ctx.beginPath(); ctx.moveTo(C.x, C.y); ctx.lineTo(P.x, P.y); ctx.moveTo(C.x - 4, C.y); ctx.lineTo(C.x + 4, C.y); ctx.moveTo(C.x, C.y - 4); ctx.lineTo(C.x, C.y + 4); ctx.stroke()
        arrow(P.x, P.y, ux, uy)
        label(P.x + ux * 12 + (ux > 0 ? ctx.measureText(d.text).width / 2 : -ctx.measureText(d.text).width / 2), P.y + uy * 12, d.text)
      } else if (d.t === 'ang') {
        const C = this.w2s(d.c), R = 30, mid = d.a0 + d.sweep / 2
        ctx.beginPath(); ctx.arc(C.x, C.y, R, -d.a0, -(d.a0 + d.sweep), d.sweep > 0); ctx.stroke()
        if (d.text) label(C.x + Math.cos(-mid) * (R + 20), C.y + Math.sin(-mid) * (R + 20), d.text)
      } else {
        const P = this.w2s(d.p); label(P.x, P.y - 11, d.text)
      }
    }
    ctx.restore()
  }
  private dimAt(e: MouseEvent) {
    const r = this.cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
    return this.dimHits.find(h => x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1) ?? null
  }

  /** A field over the quote's label: Enter reshapes the selection to the typed value (a radius also takes Ø/D + diameter), Esc or clicking away cancels. */
  private editQuote(h: { dims: Dim[]; i: number; x0: number; y0: number; x1: number; y1: number }) {
    this.qedit?.remove()
    const d = h.dims[h.i]!, z = +getComputedStyle(document.documentElement).getPropertyValue('--uiz') || 1
    const host = document.createElement('div'); host.className = 'entry'
    const wrap = document.createElement('div'); wrap.className = 'ef lock'
    const lab = document.createElement('span'); lab.textContent = d.t === 'rad' ? 'R' : ''
    const input = document.createElement('input'); input.type = 'text'; input.inputMode = 'decimal'; input.autocomplete = 'off'; input.spellcheck = false
    input.value = fmtDim(dimValue(d)); input.setAttribute('aria-label', 'Dimension')
    const unit = document.createElement('span'); unit.textContent = 'mm'
    wrap.append(lab, input, unit); host.append(wrap); this.cv.parentElement!.append(host)
    wrap.style.left = `${Math.round(h.x0 / z)}px`; wrap.style.top = `${Math.round(h.y0 / z)}px`
    this.qedit = host
    const close = () => { if (this.qedit === host) { this.qedit = null; host.remove(); this.cv.focus?.() } }
    input.addEventListener('keydown', e => {
      e.stopPropagation()
      if (e.key === 'Escape') { e.preventDefault(); close() }
      if (e.key !== 'Enter') return
      e.preventDefault()
      const t = input.value.trim().replace(',', '.'), dia = d.t === 'rad' && /^[øØdD]/.test(t), v = parseFloat(t.replace(/^[øØdDrR]\s*/, '')) / (dia ? 2 : 1)
      const ids = this.doc.selection, r = editDim(h.dims, h.i, v, this.doc.selected)
      if (!r) { this.onStatus('Dimension: invalid value'); input.select(); return }
      this.doc.checkpoint(); this.apply(r.shapes)
      if (this.created?.dims === h.dims) this.setCreated(r.shapes.filter(s => ids.includes(s.id)), r.dims)
      close(); this.render()
    })
    input.addEventListener('blur', () => setTimeout(close))
    input.focus({ preventScroll: true }); input.select()
  }

  /**
   * Ask the user to click a point (object snaps on); Esc cancels. `move` gets the snapped point under the cursor
   * before the click (e.g. to drag a preview along), `cancel` is told when Esc, or a change of tool, ends the pick.
   */
  pickPoint(msg: string, cb: (p: Pt) => void, move?: (p: Pt) => void, cancel?: () => void) {
    this.setTool('select'); this.pick = cb; this.pickMove = move ?? null; this.pickCancel = cancel ?? null; this.cv.style.cursor = 'crosshair'; this.onStatus(msg)
  }
  /** End a pick without a point. */
  private pickEnd() {
    const c = this.pickCancel; this.pick = this.pickMove = this.pickCancel = null; c?.()
  }
  setTool(t: Tool) {
    if (this.pick) this.pickEnd()
    this.tool = t; this.place = null; this.poly = []; this.drag = null; this.marker = null; this.selNode = null; this.resetEntry()
    this.cv.style.cursor = t === 'select' || t === 'node' ? '' : 'crosshair'      // creation tools use the crosshair pointer
    this.onTool(t); this.render()
  }

  // ---------- data entry (Fusion-style) ----------
  private resetEntry() { this.armed = null; this.tgt = null; this.angleGuide = null; this.downPx = null; this.entry.hide() }

  /** First point of whatever is being drawn: the length/angle or box fields are measured from here. */
  private baseOf(): Pt | null {
    const t = this.tool
    if (t === 'polyline') return this.poly[this.poly.length - 1] ?? null
    if (t === 'rect' || t === 'rectc' || t === 'ellipse' || t === 'circle' || t === 'polygon' || t === 'star') return this.armed?.a ?? (this.drag?.m === 'draw' ? this.drag.a : null)
    if (t === 'move') return this.armed?.a ?? null
    return null
  }

  /** The point the tool is aiming at: mouse → 0.1 mm step / point snaps → soft 90° angle snap → typed values. */
  private computeTarget(raw: Pt, shift: boolean): { p: Pt; fields: EntryField[] } | null {
    const base = this.baseOf(); this.angleGuide = null
    if (!base) return null
    const L = this.entry.locks, t = this.tool, S = (q: Pt) => this.w2s(q)
    const ortho = shift && (t === 'polyline' || t === 'move')
    // moving: the target snaps to the other objects, not to where the moving ones are now
    let p = this.snapPoint(raw, t === 'move' ? new Set(this.doc.selection) : new Set(), ortho ? base : undefined)
    const pointSnap = !!this.marker && this.marker.kind !== 'grid'
    const fields: EntryField[] = []
    if (t === 'rectc') {
      // centre rectangle: the first click is the centre; the fields show the full width and height
      const cb = centerBox(base, p, L.w, L.h, shift)
      p = cb.corner
      const bottom = S({ x: base.x, y: base.y - cb.hy }), right = S({ x: base.x + cb.hx, y: base.y })
      fields.push({ key: 'w', label: 'W', unit: 'mm', value: 2 * cb.hx, x: bottom.x - 46, y: bottom.y + 12 })
      fields.push({ key: 'h', label: 'H', unit: 'mm', value: 2 * cb.hy, x: right.x + 14, y: right.y - 11 })
      return { p, fields }
    }
    if (t === 'rect' || t === 'ellipse') {
      p = boxTarget(base, p, L.w, L.h, shift)
      const bottom = S({ x: (base.x + p.x) / 2, y: Math.min(base.y, p.y) }), right = S({ x: Math.max(base.x, p.x), y: (base.y + p.y) / 2 })
      fields.push({ key: 'w', label: 'W', unit: 'mm', value: Math.abs(p.x - base.x), x: bottom.x - 46, y: bottom.y + 12 })
      fields.push({ key: 'h', label: 'H', unit: 'mm', value: Math.abs(p.y - base.y), x: right.x + 14, y: right.y - 11 })
      return { p, fields }
    }
    const circle = t === 'circle'
    // Round the segment's length and angle (neat measures at any angle); an object snap or Shift-ortho keeps the point it chose.
    const fromMouse = !pointSnap && !ortho
    const r = polarTarget(base, fromMouse ? raw : p, {
      snapAngle: this.snapAngles && !pointSnap, tolDeg: 4, lockLen: circle ? L.r : L.len, lockAng: circle ? undefined : L.ang,
      lenStep: pointSnap ? 0 : this.step, angStep: pointSnap || circle ? 0 : this.angleStep,
    })
    p = r.p
    if (r.axis) this.angleGuide = { from: base, axis: r.axis }
    const b = S(base), q = S(p), m = { x: (b.x + q.x) / 2, y: (b.y + q.y) / 2 }
    const dx = q.x - b.x, dy = q.y - b.y, l = Math.hypot(dx, dy) || 1
    let nx = -dy / l, ny = dx / l; if (ny > 0) { nx = -nx; ny = -ny }   // normal pointing up the screen
    fields.push({ key: circle ? 'r' : 'len', label: t === 'polyline' || t === 'move' ? 'L' : 'R', unit: 'mm', value: r.len, x: m.x + nx * 22 - 46, y: m.y + ny * 22 - 11 })
    // the angle field sits at the start point on the side away from the segment, so the two fields never overlap
    if (!circle) fields.push({ key: 'ang', label: '∠', unit: '°', value: r.angDeg, x: dx >= 0 ? b.x - 104 : b.x + 16, y: b.y + 12 })
    return { p, fields }
  }

  /** The shape being drawn by drag or, after a click, "armed" and following the mouse. */
  private drawState(): { a: Pt; b: Pt } | null {
    const d = this.drag
    if (d?.m === 'draw') return { a: d.a, b: d.b }
    return this.armed ? { a: this.armed.a, b: this.tgt?.p ?? this.armed.a } : null
  }

  private addPolyPoint(p: Pt) { this.poly.push(p); this.entry.clearLocks(); this.focusNext = true; this.render() }

  private commitDraw(a: Pt, b: Pt) {
    const s = this.drawn(a, b)
    if (s) { this.doc.checkpoint(); this.doc.add([s]); this.setCreated([s], this.drawnDims(a, b)); this.doc.emit() }
    this.resetEntry(); this.render()
  }

  /** Enter inside a field: accept the point (typed values included) and carry on. */
  private entryEnter() {
    if (this.place) return this.placeAdvance()
    const t = this.tgt; if (!t) return
    if (this.tool === 'move' && this.armed) return this.commitMove(this.armed.a, t.p)
    if (this.tool === 'polyline') this.addPolyPoint(t.p)
    else if (this.armed) this.commitDraw(this.armed.a, t.p)
  }

  /**
   * Esc ends whatever is in progress (a polyline with segments is kept, as in Fusion) and always returns to the select tool.
   * With the select tool already active and nothing in progress it clears the selection.
   */
  private escape() {
    if (this.pick) { this.pickEnd(); this.cv.style.cursor = ''; this.marker = null; this.onStatus(''); this.render(); return }
    if (this.areaPick) { this.areaPick = null; this.onAreaExit(); this.onStatus(''); this.render(); return }
    const wasSelect = this.tool === 'select'
    if (this.place) { this.placeApi?.hover(null); this.onStatus('') }
    else if (this.tool === 'polyline' && this.poly.length >= 2) this.finishPoly(false)
    const busy = !!this.place || this.poly.length > 0 || !!this.armed || this.drag?.m === 'draw'
    this.poly = []; this.drag = null; this.place = null; this.resetEntry()
    if (!wasSelect) return this.setTool('select')
    if (!busy) { this.doc.selection = []; this.doc.emit() } else this.render()
  }

  private updateEntry() {
    if (this.place) {
      // one field next to the cursor for the measure being asked for; typing replaces the mouse value
      const st = this.place.plan[this.place.i]!, c = this.w2s(this.cursor)
      this.entry.show([{ key: 'v' + this.place.i, label: st.label, unit: st.unit, value: this.place.val, x: c.x + 20, y: c.y + 20 }], [c])
      if (this.focusNext) { this.focusNext = false; setTimeout(() => { if (this.entry.active) this.entry.focusFirst() }, 0) }
      return
    }
    const live = this.tgt && (this.armed || this.poly.length || this.drag?.m === 'draw')
    if (!live) { this.entry.hide(); return }
    this.entry.show(this.tgt!.fields, [this.w2s(this.cursor), this.w2s(this.tgt!.p)])
    if (this.focusNext) {
      this.focusNext = false
      // deferred: the browser moves focus to the page body as the default action of the click, after our handler has run
      setTimeout(() => { if (this.entry.active) this.entry.focusFirst() }, 0)
    }
  }

  // ---------- fillet / chamfer / offset by clicking ----------
  /** What the cursor would act on: the nearest corner (fillet, chamfer) or the figure and the side of it (offset). */
  private opHit(raw: Pt): OpHit | null {
    if (this.tool === 'offset') {
      let best: { s: Shape; d: number } | null = null
      for (const s of this.doc.shapes) {
        const n = s.closed ? s.pts.length : s.pts.length - 1
        for (let i = 0; i < n; i++) { const { d } = distToSegment(raw, s.pts[i]!, s.pts[(i + 1) % s.pts.length]!); if (d <= this.px(14) && (!best || d < best.d)) best = { s, d } }
      }
      if (best) { const s = (best as { s: Shape }).s; return { shapeId: s.id, side: !s.closed ? 'both' : pointInPoly(raw, s.pts) ? 'in' : 'out' } }
      // well inside a closed figure: offset inwards (the smallest one that contains the point)
      let inner: { s: Shape; a: number } | null = null
      for (const s of this.doc.shapes) {
        if (!s.closed || !pointInPoly(raw, s.pts)) continue
        const b = bboxOfPts(s.pts), a = (b.x1 - b.x0) * (b.y1 - b.y0)
        if (!inner || a < inner.a) inner = { s, a }
      }
      return inner ? { shapeId: (inner as { s: Shape }).s.id, side: 'in' } : null
    }
    let best: { id: number; i: number; d: number } | null = null
    for (const s of this.doc.shapes) s.pts.forEach((q, i) => {
      const d = Math.hypot(q.x - raw.x, q.y - raw.y)
      if (d <= this.px(12) && (!best || d < best.d)) best = { id: s.id, i, d }
    })
    return best ? { shapeId: (best as { id: number }).id, node: (best as { i: number }).i } : null
  }

  // ---------- area picking (Tab) ----------
  setAreaPick(faces: Face[] | null, chosen: number[] = []) {
    this.areaPick = faces ? { faces, chosen: new Set(chosen), active: 0 } : null
    if (this.areaPick) this.areaStatus(); else this.onStatus('')
    this.render()
  }
  private areaStatus() {
    const a = this.areaPick; if (!a) return
    this.onStatus(`Area ${a.active + 1} of ${a.faces.length} · ${a.chosen.has(a.active) ? 'included' : 'excluded'} · ${a.chosen.size} included — Tab: next, Space or click: include/exclude, A: all, Esc: done`)
  }
  private areaToggle(i: number) {
    const a = this.areaPick; if (!a) return
    a.active = i
    if (a.chosen.has(i)) a.chosen.delete(i); else a.chosen.add(i)
    this.onAreaChange([...a.chosen].sort((x, y) => x - y)); this.areaStatus(); this.render()
  }
  /** Keys while choosing areas; returns true when the key was used. */
  private areaKey(e: KeyboardEvent): boolean {
    const a = this.areaPick; if (!a || !a.faces.length) return false
    if (e.key === 'Tab') {
      e.preventDefault(); a.active = (a.active + (e.shiftKey ? -1 : 1) + a.faces.length) % a.faces.length
      this.areaStatus(); this.render(); return true
    }
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); this.areaToggle(a.active); return true }
    if (e.key.toLowerCase() === 'a' && !e.metaKey && !e.ctrlKey) {
      e.preventDefault()
      a.chosen = a.chosen.size === a.faces.length ? new Set() : new Set(a.faces.map((_, i) => i))   // all, or none when all were chosen
      this.onAreaChange([...a.chosen]); this.areaStatus(); this.render(); return true
    }
    return false
  }
  /** A point inside the area for its number tag (the box centre can fall outside a star shape). */
  private faceLabelPoint(f: Face): Pt {
    const o = f.paths[0]!, b = bboxOfPts(o), c = centerOf(b)
    const avg = { x: o.reduce((s, q) => s + q.x, 0) / o.length, y: o.reduce((s, q) => s + q.y, 0) / o.length }
    return [c, avg].find(p => inFace(p, f)) ?? c
  }

  // ---------- stepwise insertion ----------
  /**
   * Value of the current measure from the mouse (already in the panel field's units), or the typed one.
   * The mouse goes through the same snaps as the first click: on an object point the measure is exact
   * (no step rounding, no soft angle snap), so the shape passes through that point.
   */
  private placeRecalc() {
    const pl = this.place; if (!pl) return
    const st = pl.plan[pl.i]!, c = pl.centre, m = this.snapPoint(this.cursor)
    const hit = !!this.marker && this.marker.kind !== 'grid'
    const dx = m.x - c.x, dy = m.y - c.y, k = st.scale ?? 1, q = (v: number) => hit ? v : roundStep(v, this.step)
    let v: number
    if (st.measure === 'dx2') v = q(2 * Math.abs(dx)) * k
    else if (st.measure === 'dy2') v = q(2 * Math.abs(dy)) * k
    else if (st.measure === 'dist') v = q(Math.hypot(dx, dy)) * k
    else {
      let deg = (Math.atan2(dy, dx) * 180) / Math.PI
      if (this.snapAngles && !hit) { const n = Math.round(deg / 90) * 90; if (Math.abs(deg - n) <= 4) deg = n }   // soft 0/90/180/270
      if (st.measure === 'angleUp') deg -= 90
      deg = ((deg % 360) + 360) % 360
      v = hit ? deg : roundStep(deg, 0.1)
    }
    const typed = this.entry.locks['v' + pl.i]
    pl.val = typed !== undefined ? typed : v
    this.placeApi?.set({ [st.field]: pl.val })
    this.onStatus(`${pl.i + 2} of ${pl.plan.length + 1}: ${st.name}`)
  }

  private placeStart(raw: Pt) {
    const plan = this.placeApi?.plan(this.tool) ?? []
    if (!plan.length) return
    const c = this.placementPoint(raw)
    this.place = { centre: c, i: 0, plan, val: 0 }
    this.placeApi!.set({ cx: c.x, cy: c.y })
    this.entry.clearLocks(); this.focusNext = true
    this.placeRecalc(); this.render()
  }

  /** A click (or Enter) fixes the current measure and moves on; the last one creates the shape. */
  private placeAdvance() {
    const pl = this.place; if (!pl) return
    const st = pl.plan[pl.i]!
    if (st.unit === 'mm' && !(pl.val > 0)) { this.onStatus('The size must be greater than zero'); return }
    this.entry.clearLocks()
    if (pl.i === pl.plan.length - 1) {
      this.placeApi!.commit(); this.place = null; this.entry.hide(); this.onStatus(''); this.render(); return
    }
    pl.i++; this.focusNext = true; this.placeRecalc(); this.render()
  }

  // ---------- snapping ----------
  /** Insertion point for a shape: existing endpoints / midpoints / centres win, otherwise the nearest grid node. */
  private placementPoint(raw: Pt): Pt {
    const step = this.step, grid = this.snapGrid
    this.step = 0; this.snapGrid = false
    const p = this.snapPoint(raw)
    this.step = step; this.snapGrid = grid
    if (this.marker) return p                       // snapped to an object point
    return this.grid > 0 ? { x: roundStep(p.x, this.grid), y: roundStep(p.y, this.grid) } : p
  }

  private snapPoint(p: Pt, exclude: Set<number> = new Set(), ortho?: Pt): Pt {
    this.marker = null
    if (ortho) { if (Math.abs(p.x - ortho.x) > Math.abs(p.y - ortho.y)) p = { x: p.x, y: ortho.y }; else p = { x: ortho.x, y: p.y } }
    const tol = this.px(SNAP_PX)
    if (this.snapPoints) {
      let best: Marker | null = null, bd = tol
      const test = (q: Pt, kind: Marker['kind']) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = { p: q, kind } } }
      const segs: [Pt, Pt][] = []    // every segment, for crossings between lines, polylines, arcs and outlines
      for (const s of this.doc.shapes) {
        if (exclude.has(s.id)) continue
        s.pts.forEach((q, i) => {
          test(q, 'endpoint')
          const n = s.pts[(i + 1) % s.pts.length]!
          if (s.closed || i < s.pts.length - 1) { test({ x: (q.x + n.x) / 2, y: (q.y + n.y) / 2 }, 'midpoint'); segs.push([q, n]) }
        })
        test(centerOf(bboxOfPts(s.pts)), 'center')
      }
      if (this.tool === 'polyline' || this.tool === 'arc') {
        // the figure being drawn is not in the document yet, but its own points are valid targets too (alignment, closing)
        const own = this.poly, last = own.length - 1
        own.forEach((q, i) => {
          if (this.tool === 'arc' || i < last) test(q, 'endpoint')            // the point we are extending from is not a target
          if (i < last) { test({ x: (q.x + own[i + 1]!.x) / 2, y: (q.y + own[i + 1]!.y) / 2 }, 'midpoint'); segs.push([q, own[i + 1]!]) }
        })
      }
      // tested after the points, so a vertex that is also a crossing keeps its endpoint marker (equal distance does not replace it)
      const from = this.tool === 'polyline' ? this.poly[this.poly.length - 1] : undefined   // where the live segment starts: not a target
      for (const q of crossingsNear(segs, p, tol)) if (!from || Math.hypot(q.x - from.x, q.y - from.y) > 1e-6) test(q, 'intersection')
      const { w, h } = this.doc.page
      for (const q of [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }, { x: w / 2, y: h / 2 }]) test(q, 'center')
      // last resort: the nearest point on any segment (unselected shapes included), only when no vertex/crossing is in reach
      if (!best) for (const [a, b] of segs) {
        const { d, t } = distToSegment(p, a, b)
        if (d < bd) { bd = d; best = { p: { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }, kind: 'nearest' } }
      }
      if (best) { this.marker = best; return (best as Marker).p }
    }
    if (this.snapGrid && this.grid > 0) {
      const q = { x: Math.round(p.x / this.grid) * this.grid, y: Math.round(p.y / this.grid) * this.grid }
      this.marker = { p: q, kind: 'grid' }
      return q
    }
    return this.step > 0 ? { x: roundStep(p.x, this.step), y: roundStep(p.y, this.step) } : p
  }

  /** Alignment guides: snap the moving bbox edges/centre to those of other shapes and the page. */
  private guideDelta(moving: BBox, exclude: Set<number>): { dx: number | null; dy: number | null } {
    this.guides = []
    if (!this.snapGuides) return { dx: null, dy: null }
    const xs: number[] = [0, this.doc.page.w / 2, this.doc.page.w], ys: number[] = [0, this.doc.page.h / 2, this.doc.page.h]
    for (const s of this.doc.shapes) {
      if (exclude.has(s.id)) continue
      const b = bboxOfPts(s.pts), c = centerOf(b)
      xs.push(b.x0, c.x, b.x1); ys.push(b.y0, c.y, b.y1)
    }
    const tol = this.px(GUIDE_PX)
    const mc = centerOf(moving)
    const pick = (mine: number[], refs: number[]) => {
      let best: { d: number; v: number } | null = null
      for (const m of mine) for (const r of refs) { const d = r - m; if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, v: r } }
      return best as { d: number; v: number } | null
    }
    const bx = pick([moving.x0, mc.x, moving.x1], xs), by = pick([moving.y0, mc.y, moving.y1], ys)
    if (bx) this.guides.push({ axis: 'x', v: bx.v })
    if (by) this.guides.push({ axis: 'y', v: by.v })
    return { dx: bx ? bx.d : null, dy: by ? by.d : null }
  }

  // ---------- hit testing ----------
  private hitShape(p: Pt): Shape | null {
    const tol = this.px(6)
    let best: { s: Shape; d: number } | null = null
    for (const s of this.doc.shapes) {
      const n = s.closed ? s.pts.length : s.pts.length - 1
      for (let i = 0; i < n; i++) {
        const { d } = distToSegment(p, s.pts[i]!, s.pts[(i + 1) % s.pts.length]!)
        if (d <= tol && (!best || d < best.d)) best = { s, d }
      }
    }
    if (best) return (best as { s: Shape }).s
    let fill: { s: Shape; a: number } | null = null
    for (const s of this.doc.shapes) {
      if (!s.closed || !pointInPoly(p, s.pts)) continue
      const b = bboxOfPts(s.pts), a = (b.x1 - b.x0) * (b.y1 - b.y0)
      if (!fill || a < fill.a) fill = { s, a }
    }
    return fill ? (fill as { s: Shape }).s : null
  }

  private handles(b: BBox): { pt: Pt; hx: number; hy: number }[] {
    const c = centerOf(b), out: { pt: Pt; hx: number; hy: number }[] = []
    const xs = [b.x0, c.x, b.x1], ys = [b.y0, c.y, b.y1]
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (!(i === 1 && j === 1)) out.push({ pt: { x: xs[i]!, y: ys[j]! }, hx: i - 1, hy: j - 1 })
    return out
  }
  private rotHandle(b: BBox): Pt { return { x: (b.x0 + b.x1) / 2, y: b.y1 + this.px(26) } }

  // ---------- pointer events ----------
  private down(e: PointerEvent) {
    this.cv.setPointerCapture(e.pointerId)
    const rr = this.cv.getBoundingClientRect()
    if (e.button === 0 && (e.clientX - rr.left < RULER_PX || e.clientY - rr.top < RULER_PX)) return
    const raw = this.ev(e)
    if (this.areaPick && e.button === 0) {      // choosing areas: a click includes / excludes the one under the cursor
      const hit = this.areaPick.faces.findIndex(f => inFace(raw, f))
      if (hit >= 0) this.areaToggle(hit)
      return
    }
    if (e.button === 1 || e.button === 2 || this.space) { this.drag = { m: 'pan', sx: e.clientX, sy: e.clientY, ox: this.ox, oy: this.oy }; return }
    if (this.pick && e.button === 0) {
      const cb = this.pick; this.pick = this.pickMove = this.pickCancel = null; this.cv.style.cursor = ''; this.onStatus('')
      cb(this.snapPoint(raw)); this.marker = null; this.render(); return
    }
    const t = this.tool
    if (t === 'select' || t === 'node') return this.downSelect(e, raw)
    if (t === 'move') {
      // click 1: base point, click 2 (or Enter in the fields): where it goes — both snap to object points
      if (!this.doc.selection.length) { this.onStatus('Move: first select the vectors to move'); return }
      if (!this.armed) { this.armed = { a: this.snapPoint(raw) }; this.focusNext = true; this.render(); return }
      const tg = this.computeTarget(raw, e.shiftKey)
      return this.commitMove(this.armed.a, tg ? tg.p : this.snapPoint(raw, new Set(this.doc.selection)))
    }
    if (OP_TOOLS.has(t)) { const hit = this.opHit(raw); if (hit) this.opApi?.apply(t as OpTool, hit); return }
    if (this.place && this.placeTools.has(t) && !e.altKey) { this.cursor = raw; this.placeRecalc(); this.placeAdvance(); return }   // 2nd, 3rd… click: fix the current measure
    this.preview = []; this.previewDims = []   // mouse drawing replaces the panel's preview
    if (t === 'polyline') {
      const tg = this.computeTarget(raw, e.shiftKey)
      const p = tg ? tg.p : this.placementPoint(raw)      // first point: object snaps, else the 1 mm insertion grid
      if (this.poly.length > 2 && Math.hypot(p.x - this.poly[0]!.x, p.y - this.poly[0]!.y) < this.px(8)) return this.finishPoly(true)
      this.addPolyPoint(p); return
    }
    if (t === 'arc') {
      this.poly.push(this.poly.length ? this.snapPoint(raw) : this.placementPoint(raw))
      if (this.poly.length === 3) {
        const r = arcFitted(this.poly[0]!, this.poly[1]!, this.poly[2]!)
        if (r) { this.doc.checkpoint(); this.doc.add([r.shape]); this.setCreated([r.shape], arcDims(r.centre, this.poly[0]!, r.radius, r.sweepDeg)) }
        this.poly = []; this.doc.emit()
      }
      this.render(); return
    }
    if (this.armed) { const tg = this.computeTarget(raw, e.shiftKey); this.commitDraw(this.armed.a, tg ? tg.p : this.snapPoint(raw)); return }
    const a = this.snapPoint(raw)
    this.downPx = { x: e.clientX, y: e.clientY }; this.downRaw = raw; this.downAlt = e.altKey
    this.drag = { m: 'draw', a, b: a }
  }

  /** Move the selection by b − a, or leave `moveCopies` copies at 1×, 2×… that vector (the originals stay); back to the select tool. */
  private commitMove(a: Pt, b: Pt) {
    this.resetEntry(); this.moveBy(b.x - a.x, b.y - a.y); this.setTool('select')
  }
  /** Move the selection by (dx, dy), or add `moveCopies` copies at 1×…N× that vector; one undo step. */
  moveBy(dx: number, dy: number) {
    const n = Math.max(0, Math.floor(this.moveCopies)), doc = this.doc, len = Math.hypot(dx, dy)
    if (!doc.selection.length) { this.onStatus('Move: first select the vectors to move'); return }
    if (len > 1e-9) {
      doc.checkpoint()
      if (!n) doc.replaceSelected(move(doc.selected, dx, dy))
      else { const src = doc.selected, out: Shape[] = []; for (let k = 1; k <= n; k++) out.push(...move(src, k * dx, k * dy).map(s => ({ ...s, id: newId() }))); doc.add(out) }
      doc.emit()
      this.onStatus(n ? `${n} ${n === 1 ? 'copy' : 'copies'} every ${+len.toFixed(3)} mm` : `Moved by ${+len.toFixed(3)} mm (ΔX ${+dx.toFixed(3)}, ΔY ${+dy.toFixed(3)})`)
    }
  }

  private downSelect(e: PointerEvent, raw: Pt) {
    const doc = this.doc
    const sel = doc.selected, b = bboxOf(sel)
    if (this.tool === 'node') {
      for (const s of sel) {
        const i = s.pts.findIndex(q => Math.hypot(q.x - raw.x, q.y - raw.y) <= this.px(HANDLE_PX + 2))
        if (i >= 0) { doc.checkpoint(); this.selNode = { sid: s.id, idx: i }; this.drag = { m: 'node', sid: s.id, idx: i }; this.render(); return }
      }
      this.selNode = null
    } else if (b && !this.secondaryOp) {
      if (Math.hypot(raw.x - this.rotHandle(b).x, raw.y - this.rotHandle(b).y) <= this.px(HANDLE_PX + 2)) {
        const c = centerOf(b); doc.checkpoint()
        this.drag = { m: 'rotate', c, a0: Math.atan2(raw.y - c.y, raw.x - c.x), orig: sel.map(s => clone(s)) }; return
      }
      for (const h of this.handles(b)) {
        if (Math.hypot(raw.x - h.pt.x, raw.y - h.pt.y) <= this.px(HANDLE_PX + 2)) {
          const anchor = { x: h.hx === 0 ? b.x0 : h.hx > 0 ? b.x0 : b.x1, y: h.hy === 0 ? b.y0 : h.hy > 0 ? b.y0 : b.y1 }
          doc.checkpoint(); this.drag = { m: 'scale', anchor, handle: h.pt, orig: sel.map(s => clone(s)), hx: h.hx, hy: h.hy }; return
        }
      }
    }
    if (this.tool === 'select' && this.dimAt(e)) return      // a quote's label: keep the selection, a double click edits it
    const hit = this.hitShape(raw)
    if (hit) {
      if (e.shiftKey) {
        doc.selection = doc.selection.includes(hit.id) ? doc.selection.filter(i => i !== hit.id) : [...doc.selection, hit.id]
        doc.emit(); return
      }
      if (!doc.selection.includes(hit.id)) { doc.selection = [hit.id]; doc.emit() }
      if (this.tool === 'select') {
        const cur = doc.selected
        doc.checkpoint()
        this.drag = { m: 'move', start: raw, orig: cur.map(s => clone(s)), ob: bboxOf(cur)! }
      }
      return
    }
    this.drag = { m: 'marquee', a: raw, b: raw, add: e.shiftKey }
  }

  private moveEv(e: PointerEvent) {
    const raw = this.ev(e)
    this.cursor = raw; this.lastShift = e.shiftKey
    const d = this.drag, doc = this.doc
    if (this.areaPick && !d) { this.render(); return }
    if (this.pick && !d) { const p = this.snapPoint(raw); this.pickMove?.(p); this.status(); this.render(); return }
    if (!d && OP_TOOLS.has(this.tool)) { this.opHover = this.opHit(raw); this.opApi?.preview(this.tool as OpTool, this.opHover); this.render(); return }
    if (!d && this.place) { this.placeRecalc(); this.render(); return }
    if (!d && (this.tool === 'polyline' || this.tool === 'arc') && !this.poly.length) {
      const p = this.placementPoint(raw)
      if (!this.marker) this.marker = { p, kind: 'grid' }
      this.status(); this.render(); return
    }
    if (!d && this.placeTools.has(this.tool) && !this.armed) {
      // placement mode: the panel's shape follows the cursor on the grid until the first click
      const p = this.placementPoint(raw)
      if (!this.marker) this.marker = { p, kind: 'grid' }
      this.placeApi?.hover(p); this.status(); this.render(); return
    }
    if (!d) {
      if (this.tool !== 'select' && this.tool !== 'node') {
        const last = this.poly[this.poly.length - 1]
        this.snapPoint(raw, new Set(), e.shiftKey && last ? last : undefined)
      } else this.marker = null
      this.status(); this.render(); return
    }
    switch (d.m) {
      case 'pan': this.ox = d.ox + e.clientX - d.sx; this.oy = d.oy + e.clientY - d.sy; break
      case 'marquee': d.b = raw; break
      case 'draw': break   // the target (snaps + typed values) is computed in render() from the cursor
      case 'move': {
        const ex = new Set(d.orig.map(s => s.id))
        let dx = raw.x - d.start.x, dy = raw.y - d.start.y
        if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0 }
        const moved: BBox = { x0: d.ob.x0 + dx, x1: d.ob.x1 + dx, y0: d.ob.y0 + dy, y1: d.ob.y1 + dy }
        const g = this.guideDelta(moved, ex)
        this.marker = null
        if (g.dx === null || g.dy === null) {
          const ps = this.snapPoint({ x: d.start.x + dx, y: d.start.y + dy }, ex), hit = !!this.marker
          // a point snap pulls the shape onto it; otherwise it moves in whole steps instead of freely
          if (g.dx === null) dx = hit ? ps.x - d.start.x : roundStep(dx, this.step)
          if (g.dy === null) dy = hit ? ps.y - d.start.y : roundStep(dy, this.step)
        }
        if (g.dx !== null) dx += g.dx
        if (g.dy !== null) dy += g.dy
        this.apply(move(d.orig, dx, dy)); break
      }
      case 'scale': {
        const p = this.snapPoint(raw, new Set(d.orig.map(s => s.id)))
        const w = d.handle.x - d.anchor.x, h = d.handle.y - d.anchor.y
        let sx = d.hx === 0 || !w ? 1 : (p.x - d.anchor.x) / w
        let sy = d.hy === 0 || !h ? 1 : (p.y - d.anchor.y) / h
        if (d.hx !== 0 && d.hy !== 0 && !e.shiftKey) { const u = Math.abs(sx) > Math.abs(sy) ? sx : sy; sx = u; sy = u }
        this.apply(scale(d.orig, d.anchor, sx, sy)); break
      }
      case 'rotate': {
        let ang = Math.atan2(raw.y - d.c.y, raw.x - d.c.x) - d.a0
        if (e.shiftKey) ang = Math.round(ang / (Math.PI / 12)) * (Math.PI / 12)
        else if (this.snapAngles) { const q = Math.PI / 2, r = Math.round(ang / q) * q; if (Math.abs(ang - r) < (3 * Math.PI) / 180) ang = r }   // soft: only near 0/90/180/270
        this.apply(rotate(d.orig, d.c, ang)); this.onStatus(`Rotation ${(ang * 180 / Math.PI).toFixed(1)}°`); break
      }
      case 'node': {
        const s = doc.shapes.find(q => q.id === d.sid)
        if (s) { const p = this.snapPoint(raw, new Set([d.sid])); s.pts[d.idx] = { x: p.x, y: p.y }; doc.emit() }
        break
      }
    }
    this.render()
  }

  /** Write transformed copies back over the live shapes (ids preserved). */
  private apply(next: Shape[]) {
    const m = new Map(next.map(s => [s.id, s]))
    this.doc.shapes = this.doc.shapes.map(s => m.get(s.id) ?? s)
    this.doc.emit()
  }

  private up(_e: PointerEvent) {
    const d = this.drag; this.drag = null; this.guides = []
    if (!d) return
    const doc = this.doc
    if (d.m === 'marquee') {
      const x0 = Math.min(d.a.x, d.b.x), x1 = Math.max(d.a.x, d.b.x), y0 = Math.min(d.a.y, d.b.y), y1 = Math.max(d.a.y, d.b.y)
      if (x1 - x0 < this.px(3) && y1 - y0 < this.px(3)) { if (!d.add) doc.selection = []; doc.emit(); return }
      const inside = doc.shapes.filter(s => { const b = bboxOfPts(s.pts); return b.x0 >= x0 && b.x1 <= x1 && b.y0 >= y0 && b.y1 <= y1 }).map(s => s.id)
      doc.selection = d.add ? [...new Set([...doc.selection, ...inside])] : inside
      doc.emit()
    } else if (d.m === 'draw') {
      // a click (no drag) arms the tool: move, type values, then click or press Enter to finish
      if (this.downPx && Math.hypot(_e.clientX - this.downPx.x, _e.clientY - this.downPx.y) < 4) {
        // a plain click inserts the panel's shape right there; Alt+click keeps the two-click mode with typed sizes
        if (this.placeTools.has(this.tool) && !this.downAlt) { this.downPx = null; this.placeStart(this.downRaw); return }
        this.armed = { a: d.a }; this.downPx = null; this.focusNext = true; this.render(); return
      }
      this.commitDraw(d.a, d.b); return
    }
    this.render()
  }

  private dbl(e: MouseEvent) {
    const raw = this.ev(e)
    if (this.tool === 'polyline') { this.poly.pop(); return this.finishPoly(false) }
    if (this.tool === 'node') {
      for (const s of this.doc.selected) {
        const n = s.closed ? s.pts.length : s.pts.length - 1
        for (let i = 0; i < n; i++) {
          const a = s.pts[i]!, b = s.pts[(i + 1) % s.pts.length]!
          const { d, t } = distToSegment(raw, a, b)
          if (d <= this.px(6)) { this.doc.checkpoint(); s.pts.splice(i + 1, 0, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); this.doc.emit(); return }
        }
      }
    } else if (this.tool === 'select') {
      const q = this.dimAt(e)
      if (q) return this.editQuote(q)
      const hit = this.hitShape(raw)
      if (hit) { this.doc.selection = [hit.id]; this.setTool('node') }
    }
  }

  /** Shape that the current draw drag would produce (used for both preview and commit). */
  private drawn(a: Pt, b: Pt): Shape | null {
    const r = Math.hypot(b.x - a.x, b.y - a.y), ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI - 90
    switch (this.tool) {
      case 'rect': return a.x !== b.x && a.y !== b.y ? rectangle({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y), radius: this.cornerRadius }) : null
      case 'rectc': return a.x !== b.x && a.y !== b.y ? rectangle({ x: a.x - Math.abs(b.x - a.x), y: a.y - Math.abs(b.y - a.y), w: 2 * Math.abs(b.x - a.x), h: 2 * Math.abs(b.y - a.y), radius: this.cornerRadius }) : null
      case 'ellipse': return a.x !== b.x && a.y !== b.y ? ellipse({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, Math.abs(b.x - a.x), Math.abs(b.y - a.y)) : null
      case 'circle': return r > 0 ? circle(a, r) : null
      case 'polygon': return r > 0 ? polygon(a, r, this.polySides, ang) : null
      case 'star': return r > 0 ? star(a, r, r * this.starRatio, this.starPoints, ang) : null
      default: return null
    }
  }

  private finishPoly(closed: boolean) {
    if (this.poly.length >= 2) {
      const sh = mk(this.poly.map(p => ({ ...p })), closed && this.poly.length > 2)
      this.doc.checkpoint(); this.doc.add([sh]); this.setCreated([sh], polylineDims(sh.closed ? [...sh.pts, sh.pts[0]!] : sh.pts))
    }
    this.poly = []; this.resetEntry(); this.doc.emit(); this.render()
  }

  private wheel(e: WheelEvent) {
    e.preventDefault()
    const r = this.cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top
    const w = this.s2w(mx, my), k = Math.exp(-e.deltaY * 0.0015)
    this.scale = Math.min(500, Math.max(0.1, this.scale * k))
    this.ox = mx - w.x * this.scale; this.oy = my + w.y * this.scale
    this.render()
  }

  private key(e: KeyboardEvent) {
    const t = e.target as HTMLElement
    const inEntry = this.entry.owns(t), field = !!t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)
    // while drawing, a number typed anywhere but a panel field goes into the on-canvas field, even if it lost the focus
    if (!inEntry && !field && this.entry.active && !e.metaKey && !e.ctrlKey && !e.altKey && /^[0-9.,\-]$/.test(e.key)) {
      e.preventDefault(); this.entry.typeInto(e.key); return
    }
    if (field && !inEntry) return
    if (inEntry && !(e.metaKey || e.ctrlKey)) {
      // numbers and editing keys stay in the field; letters remain shortcuts (C closes, R / P / ... switch tool)
      if (/^[0-9.,\-+]$/.test(e.key) || ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Tab', 'Enter', 'Escape'].includes(e.key)) return
      e.preventDefault()
    }
    const doc = this.doc, mod = e.metaKey || e.ctrlKey
    if (this.areaPick && !inEntry && this.areaKey(e)) return
    if (e.code === 'Space') { this.space = true; e.preventDefault(); return }
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? doc.redo() : doc.undo(); return }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); doc.redo(); return }
    if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); doc.selection = doc.shapes.map(s => s.id); doc.emit(); return }
    // copy / cut / paste of shapes; inside an on-canvas field they stay the browser's text clipboard
    if (mod && !inEntry && e.key.toLowerCase() === 'c') { if (doc.copy()) { e.preventDefault(); this.onStatus(`Copied ${doc.selection.length} vector${doc.selection.length === 1 ? '' : 's'}`) } return }
    if (mod && !inEntry && e.key.toLowerCase() === 'x') { if (doc.selection.length) { e.preventDefault(); doc.checkpoint(); doc.cut(); doc.emit() } return }
    if (mod && !inEntry && e.key.toLowerCase() === 'v') { if (doc.canPaste) { e.preventDefault(); doc.checkpoint(); doc.paste(); doc.emit() } return }
    if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); doc.checkpoint(); doc.duplicate(); doc.emit(); return }
    if (e.key === 'Escape') return this.escape()
    if (e.key === 'Enter' && this.place) return this.placeAdvance()
    if (e.key === 'Enter' && this.tool === 'polyline') return this.finishPoly(false)
    if (e.key.toLowerCase() === 'c' && this.tool === 'polyline' && !mod) return this.finishPoly(true)
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (this.onDeleteKey()) return
      if (this.tool === 'node' && this.selNode) {
        const s = doc.shapes.find(q => q.id === this.selNode!.sid)
        if (s && s.pts.length > (s.closed ? 3 : 2)) { doc.checkpoint(); s.pts.splice(this.selNode.idx, 1); this.selNode = null; doc.emit() }
        return
      }
      if (doc.selection.length) { doc.checkpoint(); doc.remove([...doc.selection]); doc.emit() }
      return
    }
    if (e.key.startsWith('Arrow') && doc.selection.length) {
      e.preventDefault()
      const st = (e.shiftKey ? 10 : 1) * (this.grid > 0 && this.snapGrid ? this.grid : 1) / (e.shiftKey ? 1 : 1)
      const dx = e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0, dy = e.key === 'ArrowDown' ? -st : e.key === 'ArrowUp' ? st : 0
      doc.checkpoint(); doc.replaceSelected(move(doc.selected, dx, dy)); doc.emit(); return
    }
    if (!mod && e.shiftKey && e.key.toLowerCase() === 'r') return this.setTool('rectc')   // Shift+R: rectangle from the centre
    if (!mod && e.shiftKey && e.key.toLowerCase() === 'f') return this.setTool('fillet')   // Shift+F: fillet
    if (!mod && e.shiftKey && e.key.toLowerCase() === 'c') return this.setTool('chamfer')  // Shift+C: chamfer
    const map: Record<string, Tool> = { v: 'select', n: 'node', p: 'polyline', r: 'rect', c: 'circle', e: 'ellipse', g: 'polygon', s: 'star', a: 'arc', o: 'offset', m: 'move' }
    const tool = map[e.key.toLowerCase()]
    if (tool && !mod) this.setTool(tool)
    if (e.key.toLowerCase() === 'f' && !mod) this.fit()
  }

  private status() { this.onStatus(this.marker ? MARKER_LABEL[this.marker.kind] : '') }

  /** Width/height shown in the status bar: the shape being drawn, else the panel preview, else the selection. */
  private sizeInfo(): { w: number; h: number } | null {
    const ds = this.drawState()
    let shapes: Shape[]
    if (ds) { const s = this.drawn(ds.a, ds.b); shapes = s ? [s] : [] }
    else shapes = this.preview.length ? this.preview : this.doc.selected
    const b = bboxOf(shapes)
    return b ? { w: b.x1 - b.x0, h: b.y1 - b.y0 } : null
  }

  // ---------- rendering ----------
  private css(v: string) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim() }

  render() {
    const cv = this.cv, ctx = this.ctx, r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1
    if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr) }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, r.width, r.height)
    this.tgt = this.baseOf() ? this.computeTarget(this.cursor, this.lastShift) : null
    if (this.drag?.m === 'draw' && this.tgt) this.drag.b = this.tgt.p
    const fg = this.css('--fg'), sel_ = this.css('--sel'), prev = this.css('--prev'), guide = this.css('--guide'), line = this.css('--line'), cut = this.css('--cut'), pageBg = this.css('--page'), pageLine = this.css('--pageline')
    const { w, h } = this.doc.page
    const p0 = this.w2s({ x: 0, y: 0 }), p1 = this.w2s({ x: w, y: h })
    ctx.fillStyle = pageBg; ctx.fillRect(p0.x, p1.y, p1.x - p0.x, p0.y - p1.y)

    // grid
    if (this.showGrid && this.grid > 0) {
      let g = this.grid; while (g * this.scale < 8) g *= 2
      const a = this.s2w(0, r.height), b = this.s2w(r.width, 0)
      ctx.strokeStyle = line; ctx.globalAlpha = 1; ctx.lineWidth = 1; ctx.beginPath()
      for (let x = Math.ceil(a.x / g) * g; x <= b.x; x += g) { const s = this.w2s({ x, y: 0 }).x + 0.5; ctx.moveTo(s, 0); ctx.lineTo(s, r.height) }
      for (let y = Math.ceil(a.y / g) * g; y <= b.y; y += g) { const s = this.w2s({ x: 0, y }).y + 0.5; ctx.moveTo(0, s); ctx.lineTo(r.width, s) }
      ctx.stroke(); ctx.globalAlpha = 1
    }
    ctx.strokeStyle = pageLine; ctx.lineWidth = 1; ctx.strokeRect(p0.x, p1.y, p1.x - p0.x, p0.y - p1.y)

    const path = (pts: Pt[], closed: boolean) => {
      ctx.beginPath(); pts.forEach((q, i) => { const s = this.w2s(q); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y) }); if (closed) ctx.closePath()
    }
    if (this.areaPick) {
      const a = this.areaPick
      a.faces.forEach((f, i) => {
        ctx.beginPath()
        for (const pp of f.paths) { pp.forEach((q, k) => { const s = this.w2s(q); k ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y) }); ctx.closePath() }
        ctx.fillStyle = a.chosen.has(i) ? 'rgba(49,66,221,0.38)' : 'rgba(128,128,128,0.16)'; ctx.fill('evenodd')
        if (i === a.active) { ctx.save(); ctx.strokeStyle = '#facc14'; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.restore() }
      })
      a.faces.forEach((f, i) => {
        const s = this.w2s(this.faceLabelPoint(f))
        ctx.save(); ctx.beginPath(); ctx.arc(s.x, s.y, 9, 0, Math.PI * 2); ctx.fillStyle = i === a.active ? '#facc14' : '#fff'; ctx.fill()
        ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = '#000'; ctx.font = 'bold 11px Arial, Helvetica, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), s.x, s.y + 0.5); ctx.restore()
      })
    }
    // machine zero of the G-code (Project → Zero XY): small X/Y axes
    {
      const o = this.w2s(originOf(this.doc.page))
      ctx.save(); ctx.strokeStyle = this.css('--hl'); ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 1.5; ctx.beginPath()
      ctx.moveTo(o.x, o.y); ctx.lineTo(o.x + 16, o.y); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x, o.y - 16); ctx.stroke()
      ctx.beginPath(); ctx.arc(o.x, o.y, 3, 0, Math.PI * 2); ctx.fill()
      ctx.font = '10px Arial, Helvetica, sans-serif'; ctx.fillText('X', o.x + 18, o.y + 4); ctx.fillText('Y', o.x - 3, o.y - 19); ctx.restore()
    }
    const selSet = new Set(this.doc.selection)
    for (const s of this.doc.shapes) {
      path(s.pts, s.closed); ctx.lineWidth = selSet.has(s.id) ? 2 : 1.2; ctx.strokeStyle = selSet.has(s.id) ? sel_ : (s.color ?? fg); ctx.stroke()
    }
    if (this.sim && this.showPaths) this.drawSim(this.sim.s, this.sim.time)
    // toolpaths: cutting moves solid, selected ones heavier with their rapid moves dotted
    for (const tp of this.showPaths ? this.pathProvider() : []) {
      ctx.strokeStyle = tp.selected ? this.css('--hl') : cut; ctx.lineWidth = tp.selected ? 2.2 : 1; ctx.beginPath(); let pen = false
      for (const m of tp.moves) {
        const s = this.w2s(m)
        if (m.kind === 'rapid') pen = false
        else if (!pen) { ctx.moveTo(s.x, s.y); pen = true } else ctx.lineTo(s.x, s.y)
      }
      ctx.stroke()
      // tabs: the stretch between a vertical lift and the vertical drop that follows, drawn as a thick bar over the contour
      ctx.save(); ctx.lineWidth = tp.selected ? 6 : 4; ctx.lineCap = 'butt'; ctx.beginPath()
      let tab = false
      for (let i = 1; i < tp.moves.length; i++) {
        const a = tp.moves[i - 1]!, b = tp.moves[i]!, still = a.x === b.x && a.y === b.y
        if (b.kind === 'rapid') tab = false
        else if (still && b.z > a.z) tab = true
        else if (still && b.z < a.z) tab = false
        else if (tab) { const p = this.w2s(a), q = this.w2s(b); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y) }
      }
      ctx.stroke(); ctx.restore()
      if (tp.selected) {
        ctx.save(); ctx.setLineDash([2, 3]); ctx.strokeStyle = this.css('--shadow'); ctx.lineWidth = 1; ctx.beginPath()
        for (let i = 1; i < tp.moves.length; i++) {
          const b = tp.moves[i]!
          if (b.kind !== 'rapid') continue
          const a = this.w2s(tp.moves[i - 1]!), c = this.w2s(b); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y)
        }
        ctx.stroke(); ctx.restore()
      }
    }

    if (this.opHover) {
      const h = this.opHover, s = this.doc.shapes.find(q => q.id === h.shapeId)
      if (s) {
        ctx.save(); ctx.strokeStyle = prev; ctx.lineWidth = 2.5; ctx.fillStyle = prev
        if (h.node !== undefined) { const q = this.w2s(s.pts[h.node]!); ctx.beginPath(); ctx.arc(q.x, q.y, 7, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.arc(q.x, q.y, 2.5, 0, Math.PI * 2); ctx.fill() }
        else { path(s.pts, s.closed); ctx.stroke() }
        ctx.restore()
      }
    }
    // move tool: the selection (or its copies) dashed where it would go, and the move vector
    if (this.tool === 'move' && this.armed && this.tgt) {
      const a = this.armed.a, b = this.tgt.p, n = Math.max(1, Math.floor(this.moveCopies))
      ctx.save(); ctx.setLineDash([6, 4]); ctx.strokeStyle = prev; ctx.lineWidth = 1.6
      for (let k = 1; k <= n; k++) for (const s of move(this.doc.selected, k * (b.x - a.x), k * (b.y - a.y))) { path(s.pts, s.closed); ctx.stroke() }
      ctx.setLineDash([]); ctx.lineWidth = 1; ctx.beginPath(); const A = this.w2s(a), B = this.w2s(b); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke()
      ctx.restore()
    }
    if (this.preview.length) {
      ctx.save(); ctx.setLineDash(this.preview === this.solidPreview ? [] : [6, 4]); ctx.strokeStyle = prev; ctx.lineWidth = 1.6
      for (const s of this.preview) { path(s.pts, s.closed); ctx.stroke() }
      ctx.restore()
    }

    // guides
    ctx.save(); ctx.strokeStyle = guide; ctx.setLineDash([4, 4]); ctx.lineWidth = 1
    for (const g of this.guides) {
      ctx.beginPath()
      if (g.axis === 'x') { const x = this.w2s({ x: g.v, y: 0 }).x + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, r.height) }
      else { const y = this.w2s({ x: 0, y: g.v }).y + 0.5; ctx.moveTo(0, y); ctx.lineTo(r.width, y) }
      ctx.stroke()
    }
    ctx.restore()

    // handles / nodes
    const sel = this.doc.selected, b = bboxOf(sel)
    const sq = (p: Pt, fill: string, size = HANDLE_PX) => { const s = this.w2s(p); ctx.fillStyle = fill; ctx.strokeStyle = fg; ctx.lineWidth = 1; ctx.fillRect(s.x - size / 2 - 1, s.y - size / 2 - 1, size + 2, size + 2); ctx.strokeRect(s.x - size / 2 - 1, s.y - size / 2 - 1, size + 2, size + 2) }
    if (this.tool === 'node') {
      for (const s of sel) s.pts.forEach((q, i) => sq(q, this.selNode && this.selNode.sid === s.id && this.selNode.idx === i ? sel_ : pageBg))
    } else if (b && this.tool === 'select' && !this.secondaryOp) {
      const a = this.w2s({ x: b.x0, y: b.y1 }), c = this.w2s({ x: b.x1, y: b.y0 })
      ctx.save(); ctx.setLineDash([2, 2]); ctx.strokeStyle = fg; ctx.lineWidth = 1; ctx.strokeRect(a.x, a.y, c.x - a.x, c.y - a.y); ctx.restore()
      for (const hd of this.handles(b)) sq(hd.pt, pageBg)
      const rh = this.rotHandle(b), top = this.w2s({ x: (b.x0 + b.x1) / 2, y: b.y1 }), rs = this.w2s(rh)
      ctx.strokeStyle = fg; ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(rs.x, rs.y); ctx.stroke()
      ctx.fillStyle = pageBg; ctx.beginPath(); ctx.arc(rs.x, rs.y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
    }

    // in-progress drawing
    const d = this.drag
    ctx.strokeStyle = prev; ctx.lineWidth = 1.5
    if (d?.m === 'marquee') {
      const a = this.w2s(d.a), c = this.w2s(d.b); ctx.save(); ctx.setLineDash([4, 3]); ctx.fillStyle = prev; ctx.globalAlpha = 0.08
      ctx.fillRect(a.x, a.y, c.x - a.x, c.y - a.y); ctx.globalAlpha = 1; ctx.strokeRect(a.x, a.y, c.x - a.x, c.y - a.y); ctx.restore()
    }
    const ds = this.drawState()
    if (ds && this.tool === 'rectc') {
      const c = this.w2s(ds.a); ctx.save(); ctx.strokeStyle = prev; ctx.lineWidth = 1; ctx.beginPath()
      ctx.moveTo(c.x - 6, c.y); ctx.lineTo(c.x + 6, c.y); ctx.moveTo(c.x, c.y - 6); ctx.lineTo(c.x, c.y + 6); ctx.stroke(); ctx.restore()
    }
    if (ds) {
      const tmp = this.drawn(ds.a, ds.b)
      if (tmp && tmp.pts.length) { ctx.save(); ctx.setLineDash([4, 3]); path(tmp.pts, true); ctx.stroke(); ctx.restore() }
    }
    if (this.tool === 'arc' && this.poly.length) {
      const c = this.cursorSnapped()
      const r = this.poly.length === 2 ? arcFitted(this.poly[0]!, this.poly[1]!, c) : null
      path(r ? r.shape.pts : [...this.poly, c], false); ctx.stroke()
      if (r) this.onStatus(`Radius ${r.radius.toFixed(2)}  Angle ${Math.abs(r.sweepDeg).toFixed(1)}°`)
    }
    if (this.tool === 'polyline' && this.poly.length) {
      path([...this.poly, this.cursorSnapped()], false); ctx.stroke()
    }
    if (this.angleGuide) {
      // soft 90° snap is active: show the axis the line is locked to
      const g = this.angleGuide, o = this.w2s(g.from)
      ctx.save(); ctx.strokeStyle = guide; ctx.setLineDash([5, 4]); ctx.lineWidth = 1; ctx.beginPath()
      if (g.axis === 'h') { ctx.moveTo(0, o.y + 0.5); ctx.lineTo(r.width, o.y + 0.5) } else { ctx.moveTo(o.x + 0.5, 0); ctx.lineTo(o.x + 0.5, r.height) }
      ctx.stroke(); ctx.restore()
    }
    const ld = this.liveDims()
    this.drawDims(ld, this.tool === 'select' && !this.preview.length && !this.drawState() && ld.length > 0 && ld !== this.previewDims)
    if (this.marker) {
      const s = this.w2s(this.marker.p)
      ctx.strokeStyle = this.marker.kind === 'grid' ? this.css('--shadow') : guide; ctx.lineWidth = 1.5
      ctx.beginPath()
      if (this.marker.kind === 'endpoint') ctx.rect(s.x - 5, s.y - 5, 10, 10)
      else if (this.marker.kind === 'midpoint') { ctx.moveTo(s.x, s.y - 6); ctx.lineTo(s.x + 6, s.y + 5); ctx.lineTo(s.x - 6, s.y + 5); ctx.closePath() }
      else if (this.marker.kind === 'center') ctx.arc(s.x, s.y, 5, 0, Math.PI * 2)
      else if (this.marker.kind === 'nearest') { ctx.moveTo(s.x - 5, s.y - 5); ctx.lineTo(s.x + 5, s.y - 5); ctx.lineTo(s.x - 5, s.y + 5); ctx.lineTo(s.x + 5, s.y + 5); ctx.closePath() }
      else if (this.marker.kind === 'intersection') { ctx.moveTo(s.x - 5, s.y - 5); ctx.lineTo(s.x + 5, s.y + 5); ctx.moveTo(s.x + 5, s.y - 5); ctx.lineTo(s.x - 5, s.y + 5) }
      else { ctx.moveTo(s.x - 4, s.y); ctx.lineTo(s.x + 4, s.y); ctx.moveTo(s.x, s.y - 4); ctx.lineTo(s.x, s.y + 4) }
      ctx.stroke()
    }
    this.drawRulers(r.width, r.height)
    this.onCoords({ x: this.cursor.x, y: this.cursor.y, size: this.sizeInfo() })
    this.updateEntry()
  }
  /** The tool at the current time: no swept area (that is the 3D view's job), just a circle as wide as the cutter — filled while it cuts — with a cross. */
  private drawSim(s: Sim, time: number) {
    const at = toolAt(s, time); if (!at) return
    const ctx = this.ctx
    ctx.save()
    const p = this.w2s(at.pos), r = Math.max(3, s.paths[at.k]!.diameter * this.scale / 2)
    ctx.globalAlpha = 1; ctx.lineWidth = 1.5; ctx.strokeStyle = this.css('--fg'); ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
    if (at.pos.z < 0) { ctx.fillStyle = this.css('--hl'); ctx.globalAlpha = 0.6; ctx.fill(); ctx.globalAlpha = 1 }
    ctx.stroke(); ctx.beginPath(); ctx.moveTo(p.x - r - 4, p.y); ctx.lineTo(p.x + r + 4, p.y); ctx.moveTo(p.x, p.y - r - 4); ctx.lineTo(p.x, p.y + r + 4); ctx.stroke()
    ctx.restore()
  }

  /** mm rulers along the top and left edges, with a marker line at the cursor. */
  private drawRulers(w: number, h: number) {
    const ctx = this.ctx, T = RULER_PX, face = this.css('--ruler'), ink = this.css('--fg'), edge = this.css('--shadow')
    ctx.save()
    ctx.fillStyle = face; ctx.fillRect(0, 0, w, T); ctx.fillRect(0, 0, T, h)
    ctx.strokeStyle = edge; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, T + 0.5); ctx.lineTo(w, T + 0.5); ctx.moveTo(T + 0.5, 0); ctx.lineTo(T + 0.5, h); ctx.stroke()
    const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000]
    const major = steps.find(s => s * this.scale >= 60) ?? steps[steps.length - 1]!
    const minor = major / 10, minorOk = minor * this.scale >= 4
    const lo = this.s2w(T, h), hi = this.s2w(w, T)
    ctx.font = '10px Arial, Helvetica, sans-serif'; ctx.fillStyle = ink; ctx.strokeStyle = ink; ctx.textBaseline = 'alphabetic'
    const label = (v: number) => String(+v.toFixed(3))
    ctx.beginPath()
    for (let k = Math.ceil(lo.x / minor); k <= Math.floor(hi.x / minor); k++) {
      const x = Math.round(this.w2s({ x: k * minor, y: 0 }).x) + 0.5, isMajor = k % 10 === 0, half = k % 5 === 0
      if (x < T || (!minorOk && !isMajor)) continue
      ctx.moveTo(x, T); ctx.lineTo(x, T - (isMajor ? 10 : half ? 6 : 3))
    }
    for (let k = Math.ceil(lo.y / minor); k <= Math.floor(hi.y / minor); k++) {
      const y = Math.round(this.w2s({ x: 0, y: k * minor }).y) + 0.5, isMajor = k % 10 === 0, half = k % 5 === 0
      if (y < T || (!minorOk && !isMajor)) continue
      ctx.moveTo(T, y); ctx.lineTo(T - (isMajor ? 10 : half ? 6 : 3), y)
    }
    ctx.stroke()
    ctx.textAlign = 'left'
    for (let k = Math.ceil(lo.x / major); k <= Math.floor(hi.x / major); k++) {
      const x = this.w2s({ x: k * major, y: 0 }).x; if (x > T + 2) ctx.fillText(label(k * major), x + 3, 9)
    }
    for (let k = Math.ceil(lo.y / major); k <= Math.floor(hi.y / major); k++) {
      const y = this.w2s({ x: 0, y: k * major }).y
      if (y > T + 2) { ctx.save(); ctx.translate(9, y - 3); ctx.rotate(-Math.PI / 2); ctx.fillText(label(k * major), 0, 0); ctx.restore() }
    }
    // cursor marker
    const c = this.w2s(this.cursor)
    ctx.strokeStyle = this.css('--sel'); ctx.beginPath()
    if (c.x > T) { ctx.moveTo(c.x + 0.5, 0); ctx.lineTo(c.x + 0.5, T) }
    if (c.y > T) { ctx.moveTo(0, c.y + 0.5); ctx.lineTo(T, c.y + 0.5) }
    ctx.stroke()
    ctx.fillStyle = face; ctx.fillRect(w - 66, 1, 66, T - 2); ctx.fillStyle = ink; ctx.textAlign = 'right'; ctx.fillText('millimetres', w - 6, 13)
    ctx.restore()
  }

  private cursorSnapped(): Pt { return this.tgt?.p ?? this.marker?.p ?? this.cursor }
}

export { newId }
