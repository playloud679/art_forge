// Docs: docs/modules/core/dims.md
import { bboxOf, rotate, mk } from './ops'
import type { Pt, Shape } from './types'

/** Dimension annotations in world coordinates. `off` is a screen-pixel offset to the left of a→b. */
export type Dim =
  | { t: 'lin'; a: Pt; b: Pt; off: number; text: string }
  | { t: 'rad'; c: Pt; p: Pt; text: string }
  | { t: 'ang'; c: Pt; a0: number; sweep: number; text: string }
  | { t: 'lab'; p: Pt; text: string }

const DEG = Math.PI / 180
export const f = (v: number) => String(+v.toFixed(2))
const rot = (pts: Pt[], c: Pt, angle: number): Pt[] => (angle ? rotate([mk(pts, false)], c, angle * DEG)[0]!.pts : pts)

/** Width below and height to the right of an (optionally rotated) box with start corner (x,y). */
function boxDims(x: number, y: number, w: number, h: number, angle: number): Dim[] {
  const [a, b, c] = rot([{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }], { x, y }, angle)
  return [{ t: 'lin', a: a!, b: b!, off: -26, text: f(w) }, { t: 'lin', a: b!, b: c!, off: -26, text: f(h) }]
}

export function rectDims(x: number, y: number, w: number, h: number, radius = 0, angle = 0): Dim[] {
  const out = boxDims(x, y, w, h, angle)
  const r = Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2)
  if (r > 0) {
    const [c, p] = rot([{ x: x + r, y: y + r }, { x: x + r - r * Math.SQRT1_2, y: y + r - r * Math.SQRT1_2 }], { x, y }, angle)
    out.push({ t: 'rad', c: c!, p: p!, text: 'R' + f(r) })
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
  return [{ t: 'rad', c, p: { x: c.x + r * Math.cos(a0), y: c.y + r * Math.sin(a0) }, text: `R${f(r)}  ${n} lati` }]
}

export function starDims(c: Pt, ro: number, ri: number, n: number, angle = 0): Dim[] {
  const a0 = Math.PI / 2 + angle * DEG, ai = a0 + Math.PI / n
  return [
    { t: 'rad', c, p: { x: c.x + ro * Math.cos(a0), y: c.y + ro * Math.sin(a0) }, text: `Re ${f(ro)}  ${n} punte` },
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
