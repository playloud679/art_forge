// Docs: docs/modules/core/dims.md
import { bboxOf, rotate, mk } from './ops'
import type { Pt, Shape } from './types'

/** Dimension annotations in world coordinates. `off` is a screen-pixel offset to the left of a→b. */
export type Dim =
  | { t: 'lin'; a: Pt; b: Pt; off: number; text: string; keep?: number }
  | { t: 'rad'; c: Pt; p: Pt; text: string; fixed?: boolean }
  | { t: 'ang'; c: Pt; a0: number; sweep: number; text: string }
  | { t: 'lab'; p: Pt; text: string }

const DEG = Math.PI / 180
export const f = (v: number) => String(+v.toFixed(2))
const rot = (pts: Pt[], c: Pt, angle: number): Pt[] => (angle ? rotate([mk(pts, false)], c, angle * DEG)[0]!.pts : pts)

/** Width below and height to the right of an (optionally rotated) box with start corner (x,y). */
function boxDims(x: number, y: number, w: number, h: number, angle: number, keep = 0): Dim[] {
  const [a, b, c] = rot([{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }], { x, y }, angle)
  const k = keep > 0 ? { keep } : {}
  return [{ t: 'lin', a: a!, b: b!, off: -26, text: f(w), ...k }, { t: 'lin', a: b!, b: c!, off: -26, text: f(h), ...k }]
}

export function rectDims(x: number, y: number, w: number, h: number, radius = 0, angle = 0): Dim[] {
  const r = Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2)
  const out = boxDims(x, y, w, h, angle, r)
  if (r > 0) {
    const [c, p] = rot([{ x: x + r, y: y + r }, { x: x + r - r * Math.SQRT1_2, y: y + r - r * Math.SQRT1_2 }], { x, y }, angle)
    out.push({ t: 'rad', c: c!, p: p!, text: 'R' + f(r), fixed: true })
  }
  if (angle) out.push({ t: 'ang', c: { x, y }, a0: 0, sweep: angle * DEG, text: f(angle) + '°' })
  return out
}

export function circleDims(c: Pt, r: number): Dim[] {
  return [{ t: 'rad', c, p: { x: c.x + r * Math.SQRT1_2, y: c.y + r * Math.SQRT1_2 }, text: `R${f(r)}  Ø${f(2 * r)}` }]
}

export function ellipseDims(c: Pt, w: number, h: number, angle = 0): Dim[] {
  return boxDims(c.x - w / 2, c.y - h / 2, w, h, 0).map(d => {
    if (!angle || d.t !== 'lin') return d
    const [a, b] = rot([d.a, d.b], c, angle)
    return { ...d, a: a!, b: b! }
  })
}

export function polygonDims(c: Pt, r: number, n: number, angle = 0): Dim[] {
  const a0 = Math.PI / 2 + angle * DEG
  return [{ t: 'rad', c, p: { x: c.x + r * Math.cos(a0), y: c.y + r * Math.sin(a0) }, text: `R${f(r)}  ${n} sides` }]
}

export function starDims(c: Pt, ro: number, ri: number, n: number, angle = 0): Dim[] {
  const a0 = Math.PI / 2 + angle * DEG, ai = a0 + Math.PI / n
  return [
    { t: 'rad', c, p: { x: c.x + ro * Math.cos(a0), y: c.y + ro * Math.sin(a0) }, text: `Ro ${f(ro)}  ${n} points` },
    { t: 'rad', c, p: { x: c.x + ri * Math.cos(ai), y: c.y + ri * Math.sin(ai) }, text: `Ri ${f(ri)}` },
  ]
}

export function arcDims(c: Pt, s: Pt, radius: number, sweepDeg: number): Dim[] {
  const a0 = Math.atan2(s.y - c.y, s.x - c.x)
  return [{ t: 'rad', c, p: s, text: 'R' + f(radius) }, { t: 'ang', c, a0, sweep: sweepDeg * DEG, text: f(Math.abs(sweepDeg)) + '°' }]
}

/** Segment lengths, plus the angle of the last segment against the X axis. */
export function polylineDims(pts: Pt[]): Dim[] {
  const out: Dim[] = []
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!
    out.push({ t: 'lab', p: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, text: f(Math.hypot(b.x - a.x, b.y - a.y)) })
  }
  if (pts.length >= 2) {
    const a = pts[pts.length - 2]!, b = pts[pts.length - 1]!
    const ang = Math.atan2(b.y - a.y, b.x - a.x)
    if (Math.abs(ang) > 1e-6) out.push({ t: 'ang', c: a, a0: 0, sweep: ang, text: f(ang / DEG) + '°' })
  }
  return out
}

/** Overall width / height of a set of shapes. */
export function bboxDims(shapes: Shape[]): Dim[] {
  const b = bboxOf(shapes)
  return b ? boxDims(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, 0) : []
}

/** Whether `editDim` can change this quote: lengths and radii can; angles, plain labels and a rectangle's corner radius cannot. */
export const editable = (d: Dim) => d.t === 'lin' || (d.t === 'rad' && !d.fixed)

/** The number a quote measures: a length, or a radius. */
export const dimValue = (d: Dim) => d.t === 'lin' ? Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) : d.t === 'rad' ? Math.hypot(d.p.x - d.c.x, d.p.y - d.c.y) : NaN

/**
 * Give quote `i` the value `v` by reshaping `shapes` (the shapes the quotes describe); the other quotes follow.
 * Length a→b: everything is stretched along a→b, `a` fixed — or, with `keep` (a rectangle's corner radius), the far half
 * is slid so the corners keep their shape. Radius: the points at that distance from the centre move radially (whole
 * circle, polygon corners, outer or inner star points). Null when the quote is not editable or `v` cannot be built.
 */
export function editDim(dims: Dim[], i: number, v: number, shapes: Shape[]): { shapes: Shape[]; dims: Dim[] } | null {
  const d = dims[i], L = d ? dimValue(d) : NaN
  if (!d || !editable(d) || !(v > 0) || !(L > 1e-9)) return null
  let map: (p: Pt) => Pt
  if (d.t === 'lin') {
    const ux = (d.b.x - d.a.x) / L, uy = (d.b.y - d.a.y) / L, keep = d.keep ?? 0
    if (keep && v < 2 * keep - 1e-9) return null
    map = p => {
      const s = (p.x - d.a.x) * ux + (p.y - d.a.y) * uy, m = keep ? (s > L / 2 ? v - L : 0) : s * (v / L - 1)
      return { x: p.x + ux * m, y: p.y + uy * m }
    }
  } else {
    const c = (d as { c: Pt }).c, tol = Math.max(1e-6, L * 1e-3), k = v / L
    map = p => Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - L) <= tol ? { x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k } : p
  }
  const out = shapes.map(s => ({ ...s, pts: s.pts.map(map) }))
  const nd: Dim[] = []
  for (const q of dims) {
    if (q.t === 'lin') { const a = map(q.a), b = map(q.b); nd.push({ ...q, a, b, text: f(Math.hypot(b.x - a.x, b.y - a.y)) }) }
    else if (q.t === 'rad') {
      if (d.t === 'lin' && !q.fixed) continue            // a stretched circle or polygon has no single radius any more
      const p = d.t === 'rad' ? map(q.p) : q.p, r = Math.hypot(p.x - q.c.x, p.y - q.c.y)
      nd.push({ ...q, p, text: q.text.replace(/^(\D*)[\d.]+/, `$1${f(r)}`).replace(/Ø[\d.]+/, `Ø${f(2 * r)}`) })
    } else if (q.t === 'ang') nd.push({ ...q, c: map(q.c) })
    else nd.push({ ...q, p: map(q.p) })
  }
  return { shapes: out, dims: nd }
}
