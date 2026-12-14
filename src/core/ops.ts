// Docs: docs/modules/core/ops.md
import ClipperLib from 'clipper-lib'
import { offsetPolys } from './toolpath'
import type { Poly, Pt, Shape } from './types'

export interface BBox { x0: number; y0: number; x1: number; y1: number }
export type AlignMode = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom'
export type BoolOp = 'union' | 'subtract' | 'intersect' | 'xor'

const SCALE = 1000
let uid = 1_000_000
export const newId = () => uid++
/** After loading a file: make sure freshly created shapes can never reuse an id that is already in the document. */
export const reserveIds = (max: number) => { if (max >= uid) uid = Math.floor(max) + 1 }

export const clone = (s: Shape, id = s.id): Shape => ({ ...s, id, pts: s.pts.map(p => ({ ...p })) })
/**
 * Throws when a point of the shapes is not a finite number (NaN, ±Infinity): such geometry never becomes a shape or enters
 * the document (`mk`, and `core/doc` on every add). Returns the shapes.
 */
export function assertFinite<T extends { id?: number; pts: Poly }>(ss: T[]): T[] {
  for (const s of ss) for (const p of s.pts) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error(`invalid geometry: ${s.id === undefined ? 'a vector' : `vector ${s.id}`} has a point that is not a finite number (x ${p.x}, y ${p.y})`)
  }
  return ss
}
export const mk = (pts: Poly, closed: boolean): Shape => assertFinite([{ id: newId(), pts, closed }])[0]!

export function bboxOfPts(pts: Poly): BBox {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y) }
  return { x0, y0, x1, y1 }
}
export function bboxOf(shapes: Shape[]): BBox | null {
  if (!shapes.length) return null
  const b = shapes.map(s => bboxOfPts(s.pts))
  return { x0: Math.min(...b.map(q => q.x0)), y0: Math.min(...b.map(q => q.y0)), x1: Math.max(...b.map(q => q.x1)), y1: Math.max(...b.map(q => q.y1)) }
}
export const centerOf = (b: BBox): Pt => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 })

export function mapShapes(shapes: Shape[], f: (p: Pt) => Pt): Shape[] {
  return shapes.map(s => ({ ...s, pts: s.pts.map(f) }))
}
export const move = (s: Shape[], dx: number, dy: number) => mapShapes(s, p => ({ x: p.x + dx, y: p.y + dy }))
export function rotate(s: Shape[], c: Pt, ang: number) {
  const co = Math.cos(ang), si = Math.sin(ang)
  return mapShapes(s, p => ({ x: c.x + (p.x - c.x) * co - (p.y - c.y) * si, y: c.y + (p.x - c.x) * si + (p.y - c.y) * co }))
}
export const scale = (s: Shape[], c: Pt, sx: number, sy: number) => mapShapes(s, p => ({ x: c.x + (p.x - c.x) * sx, y: c.y + (p.y - c.y) * sy }))
export const mirror = (s: Shape[], c: Pt, axis: 'h' | 'v') => scale(s, c, axis === 'h' ? -1 : 1, axis === 'v' ? -1 : 1)

/** Move each shape so that its own bbox edge/centre meets the reference bbox. */
export function align(shapes: Shape[], mode: AlignMode, ref: BBox): Shape[] {
  return shapes.map(s => {
    const b = bboxOfPts(s.pts), c = centerOf(b), rc = centerOf(ref)
    let dx = 0, dy = 0
    if (mode === 'left') dx = ref.x0 - b.x0
    else if (mode === 'right') dx = ref.x1 - b.x1
    else if (mode === 'hcenter') dx = rc.x - c.x
    else if (mode === 'bottom') dy = ref.y0 - b.y0
    else if (mode === 'top') dy = ref.y1 - b.y1
    else dy = rc.y - c.y
    return move([s], dx, dy)[0]!
  })
}

/** Equalise either the centre spacing or the gaps between shapes along one axis. */
export function distribute(shapes: Shape[], axis: 'h' | 'v', by: 'centers' | 'gaps'): Shape[] {
  if (shapes.length < 3) return shapes
  const lo = (b: BBox) => (axis === 'h' ? b.x0 : b.y0), hi = (b: BBox) => (axis === 'h' ? b.x1 : b.y1)
  const items = shapes.map((s, i) => ({ s, i, b: bboxOfPts(s.pts) })).sort((a, b) => (lo(a.b) + hi(a.b)) - (lo(b.b) + hi(b.b)))
  const first = items[0]!, last = items[items.length - 1]!
  const out = new Array<Shape>(shapes.length)
  out[first.i] = first.s; out[last.i] = last.s
  if (by === 'centers') {
    const c0 = (lo(first.b) + hi(first.b)) / 2, c1 = (lo(last.b) + hi(last.b)) / 2
    items.forEach((it, k) => {
      if (it === first || it === last) return
      const d = c0 + ((c1 - c0) * k) / (items.length - 1) - (lo(it.b) + hi(it.b)) / 2
      out[it.i] = axis === 'h' ? move([it.s], d, 0)[0]! : move([it.s], 0, d)[0]!
    })
  } else {
    const inner = items.slice(1, -1), span = lo(last.b) - hi(first.b)
    const gap = (span - inner.reduce((a, it) => a + hi(it.b) - lo(it.b), 0)) / (items.length - 1)
    let cur = hi(first.b) + gap
    for (const it of inner) {
      const d = cur - lo(it.b)
      out[it.i] = axis === 'h' ? move([it.s], d, 0)[0]! : move([it.s], 0, d)[0]!
      cur += hi(it.b) - lo(it.b) + gap
    }
  }
  return out
}

const toC = (p: Poly) => p.map(q => ({ X: Math.round(q.x * SCALE), Y: Math.round(q.y * SCALE) }))
const fromC = (p: { X: number; Y: number }[]): Poly => p.map(q => ({ x: q.X / SCALE, y: q.Y / SCALE }))

/** First shape is the subject; the rest are clips (subtract removes them from the subject). */
export function booleanOp(shapes: Shape[], op: BoolOp): Shape[] {
  const closed = shapes.filter(s => s.closed && s.pts.length > 2)
  if (closed.length < 2) return closed
  const c = new ClipperLib.Clipper()
  const [subj, ...clips] = closed
  c.AddPath(toC(subj!.pts), ClipperLib.PolyType.ptSubject, true)
  const union = op === 'union' || op === 'xor'
  for (const s of clips) c.AddPath(toC(s.pts), union && op === 'union' ? ClipperLib.PolyType.ptSubject : ClipperLib.PolyType.ptClip, true)
  const type = { union: ClipperLib.ClipType.ctUnion, subtract: ClipperLib.ClipType.ctDifference, intersect: ClipperLib.ClipType.ctIntersection, xor: ClipperLib.ClipType.ctXor }[op]
  const sol: any[] = []
  c.Execute(type, sol, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero)
  return sol.map(p => mk(fromC(p), true))
}

export function offsetShape(s: Shape, delta: number): Shape[] {
  if (s.closed) return offsetPolys([s.pts], delta).map(p => mk(p, true))
  const co = new ClipperLib.ClipperOffset(2, 0.05 * SCALE)
  co.AddPath(toC(s.pts), ClipperLib.JoinType.jtRound, ClipperLib.EndType.etOpenRound)
  const sol: any[] = []
  co.Execute(sol, Math.abs(delta) * SCALE)
  return sol.map(p => mk(fromC(p), true))
}

/** Chain open shapes whose end points coincide within tol. */
export function join(shapes: Shape[], tol = 0.01): Shape[] {
  const open = shapes.filter(s => !s.closed).map(s => s.pts.map(p => ({ ...p })))
  const rest = shapes.filter(s => s.closed)
  const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
  const out: Shape[] = []
  while (open.length) {
    let chain = open.shift()!, grew = true
    while (grew) {
      grew = false
      for (let i = 0; i < open.length; i++) {
        const o = open[i]!, h = chain[0]!, t = chain[chain.length - 1]!
        let next: Poly | null = null
        if (d(t, o[0]!) <= tol) next = [...chain, ...o.slice(1)]
        else if (d(t, o[o.length - 1]!) <= tol) next = [...chain, ...[...o].reverse().slice(1)]
        else if (d(h, o[o.length - 1]!) <= tol) next = [...o, ...chain.slice(1)]
        else if (d(h, o[0]!) <= tol) next = [...[...o].reverse(), ...chain.slice(1)]
        if (next) { chain = next; open.splice(i, 1); grew = true; break }
      }
    }
    const closed = chain.length > 2 && d(chain[0]!, chain[chain.length - 1]!) <= tol
    out.push(mk(closed ? chain.slice(0, -1) : chain, closed))
  }
  return [...rest, ...out]
}

export const reverse = (s: Shape): Shape => ({ ...s, pts: [...s.pts].reverse() })

export function rectArray(shapes: Shape[], nx: number, ny: number, dx: number, dy: number): Shape[] {
  const out: Shape[] = []
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    if (i === 0 && j === 0) continue
    out.push(...move(shapes, i * dx, j * dy).map(s => ({ ...s, id: newId() })))
  }
  return out
}
/**
 * Circular series around c: n items (the original included) over totalDeg (360 = full turn, else first and last at the ends).
 * With radius > 0 the original is first moved so that its centre lies that far from c (along its current direction from c,
 * straight up when it sits on c). `rotateItems` false keeps every copy upright (only its position turns).
 * Returns the (possibly moved) original — same ids — and the new copies.
 */
export function polarSeries(shapes: Shape[], c: Pt, n: number, totalDeg: number, radius = 0, rotateItems = true): { first: Shape[]; copies: Shape[] } {
  const b = bboxOf(shapes)
  if (!b) return { first: [], copies: [] }
  let sc = centerOf(b), first = shapes
  const d = Math.hypot(sc.x - c.x, sc.y - c.y)
  if (radius > 0 && Math.abs(radius - d) > 1e-9) {
    const ux = d > 1e-9 ? (sc.x - c.x) / d : 0, uy = d > 1e-9 ? (sc.y - c.y) / d : 1
    const to = { x: c.x + ux * radius, y: c.y + uy * radius }
    first = move(shapes, to.x - sc.x, to.y - sc.y); sc = to
  }
  const step = (totalDeg / (totalDeg >= 360 ? n : Math.max(1, n - 1))) * Math.PI / 180, copies: Shape[] = []
  for (let i = 1; i < n; i++) {
    const a = step * i, co = Math.cos(a), si = Math.sin(a)
    const moved = rotateItems ? rotate(first, c, a)
      : move(first, c.x + (sc.x - c.x) * co - (sc.y - c.y) * si - sc.x, c.y + (sc.x - c.x) * si + (sc.y - c.y) * co - sc.y)
    copies.push(...moved.map(s => ({ ...s, id: newId() })))
  }
  return { first, copies }
}

export function polarArray(shapes: Shape[], c: Pt, n: number, totalDeg: number): Shape[] {
  const out: Shape[] = []
  const step = (totalDeg / (totalDeg >= 360 ? n : Math.max(1, n - 1))) * Math.PI / 180
  for (let i = 1; i < n; i++) out.push(...rotate(shapes, c, step * i).map(s => ({ ...s, id: newId() })))
  return out
}

export const rectShape = (a: Pt, b: Pt) => mk([{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }], true)
export function ellipseShape(c: Pt, rx: number, ry: number, n = 96): Shape {
  return mk(Array.from({ length: n }, (_, i) => ({ x: c.x + rx * Math.cos((2 * Math.PI * i) / n), y: c.y + ry * Math.sin((2 * Math.PI * i) / n) })), true)
}
export function polygonShape(c: Pt, r: number, sides: number, a0 = Math.PI / 2): Shape {
  return mk(Array.from({ length: sides }, (_, i) => ({ x: c.x + r * Math.cos(a0 + (2 * Math.PI * i) / sides), y: c.y + r * Math.sin(a0 + (2 * Math.PI * i) / sides) })), true)
}

export function distToSegment(p: Pt, a: Pt, b: Pt): { d: number; t: number } {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0
  return { d: Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)), t }
}
/** Crossing point of segments ab and cd (ends included), or null when they miss or are parallel/collinear. */
export function segIntersect(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y
  const den = rx * sy - ry * sx
  if (Math.abs(den) < 1e-12 * (Math.hypot(rx, ry) * Math.hypot(sx, sy) || 1)) return null
  const qx = c.x - a.x, qy = c.y - a.y
  const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den
  const e = 1e-9
  return t >= -e && t <= 1 + e && u >= -e && u <= 1 + e ? { x: a.x + t * rx, y: a.y + t * ry } : null
}

/**
 * Crossings of the given segments that lie within `tol` of p. Only segments passing within `tol` of p
 * can cross there, so they are filtered first and the pairwise test runs on a handful of them.
 */
export function crossingsNear(segs: [Pt, Pt][], p: Pt, tol: number): Pt[] {
  const near = segs.filter(([a, b]) => distToSegment(p, a, b).d <= tol), out: Pt[] = []
  for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
    const q = segIntersect(near[i]![0], near[i]![1], near[j]![0], near[j]![1])
    if (q && Math.hypot(q.x - p.x, q.y - p.y) <= tol) out.push(q)
  }
  return out
}

export function pointInPoly(p: Pt, poly: Poly): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

export function toDxf(shapes: Shape[]): string {
  const e = shapes.map(s => ['0', 'LWPOLYLINE', '8', '0', '90', String(s.pts.length), '70', s.closed ? '1' : '0', ...s.pts.flatMap(p => ['10', String(p.x), '20', String(p.y)])].join('\n'))
  return ['0', 'SECTION', '2', 'ENTITIES', ...e, '0', 'ENDSEC', '0', 'EOF', ''].join('\n')
}
