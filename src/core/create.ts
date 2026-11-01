// Docs: docs/modules/core/create.md
import ClipperLib from 'clipper-lib'
import { bboxOf, bboxOfPts, centerOf, mk, rotate } from './ops'
import type { Poly, Pt, Shape } from './types'

const TOL = 0.01
const DEG = Math.PI / 180
const SCALE = 1000
const toC = (p: Poly) => p.map(q => ({ X: Math.round(q.x * SCALE), Y: Math.round(q.y * SCALE) }))
const fromC = (p: { X: number; Y: number }[]): Poly => p.map(q => ({ x: q.X / SCALE, y: q.Y / SCALE }))

/** Segments needed so the chord error stays below TOL for an arc of the given sweep. */
export function arcSteps(r: number, sweep: number, max = 720): number {
  const step = 2 * Math.acos(Math.max(0, 1 - TOL / Math.max(r, TOL)))
  return Math.min(max, Math.max(2, Math.ceil(Math.abs(sweep) / (step || 1))))
}

function arcPts(c: Pt, r: number, a0: number, sweep: number): Pt[] {
  const n = arcSteps(r, sweep)
  return Array.from({ length: n + 1 }, (_, i) => ({ x: c.x + r * Math.cos(a0 + (sweep * i) / n), y: c.y + r * Math.sin(a0 + (sweep * i) / n) }))
}

// ---------- primitives ----------

export interface RectParams { x: number; y: number; w: number; h: number; radius?: number; invert?: boolean; angle?: number }

/** Rectangle from its start corner (bottom-left before rotation); rotation is about the start corner. */
export function rectangle(p: RectParams): Shape {
  const { x, y, w, h } = p
  const r = Math.max(0, Math.min(p.radius ?? 0, Math.abs(w) / 2, Math.abs(h) / 2))
  let pts: Pt[]
  if (r <= 0) pts = [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]
  else {
    const q = Math.PI / 2
    // corners in CCW order: BR, TR, TL, BL — arc centre and start angle for convex / inverted (cove) corners
    const convex = [
      { c: { x: x + w - r, y: y + r }, a: -q, s: q }, { c: { x: x + w - r, y: y + h - r }, a: 0, s: q },
      { c: { x: x + r, y: y + h - r }, a: q, s: q }, { c: { x: x + r, y: y + r }, a: 2 * q, s: q },
    ]
    const cove = [
      { c: { x: x + w, y }, a: 2 * q, s: -q }, { c: { x: x + w, y: y + h }, a: 3 * q, s: -q },
      { c: { x, y: y + h }, a: 0, s: -q }, { c: { x, y }, a: q, s: -q },
    ]
    pts = (p.invert ? cove : convex).flatMap(k => arcPts(k.c, r, k.a, k.s))
  }
  const s = mk(pts, true)
  return p.angle ? { ...s, pts: rotate([s], { x, y }, p.angle * DEG)[0]!.pts } : s
}

export function circle(c: Pt, r: number): Shape {
  const n = Math.max(24, arcSteps(r, 2 * Math.PI))
  return mk(Array.from({ length: n }, (_, i) => ({ x: c.x + r * Math.cos((2 * Math.PI * i) / n), y: c.y + r * Math.sin((2 * Math.PI * i) / n) })), true)
}

export function ellipse(c: Pt, w: number, h: number, angle = 0): Shape {
  const rx = w / 2, ry = h / 2, n = Math.max(24, arcSteps(Math.max(rx, ry), 2 * Math.PI))
  const s = mk(Array.from({ length: n }, (_, i) => ({ x: c.x + rx * Math.cos((2 * Math.PI * i) / n), y: c.y + ry * Math.sin((2 * Math.PI * i) / n) })), true)
  return angle ? { ...s, pts: rotate([s], c, angle * DEG)[0]!.pts } : s
}

/** Regular polygon with `n` corners on a circle of radius r. angle 0 puts a corner at the top. */
export function polygon(c: Pt, r: number, n: number, angle = 0): Shape {
  const a0 = Math.PI / 2 + angle * DEG
  return mk(Array.from({ length: n }, (_, i) => ({ x: c.x + r * Math.cos(a0 + (2 * Math.PI * i) / n), y: c.y + r * Math.sin(a0 + (2 * Math.PI * i) / n) })), true)
}

export function star(c: Pt, rOuter: number, rInner: number, points: number, angle = 0): Shape {
  const a0 = Math.PI / 2 + angle * DEG, n = points * 2
  return mk(Array.from({ length: n }, (_, i) => {
    const r = i % 2 ? rInner : rOuter, a = a0 + (Math.PI * i) / points
    return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) }
  }), true)
}

// ---------- arcs ----------

export interface ArcResult { shape: Shape; radius: number; sweepDeg: number; centre: Pt }
const norm = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)

/** Centre / start / end arc. The end point only sets the end angle; the radius comes from the start point. */
export function arcSwept(c: Pt, s: Pt, e: Pt, clockwise: boolean): ArcResult | null {
  const r = Math.hypot(s.x - c.x, s.y - c.y)
  if (r < 1e-9) return null
  const a0 = Math.atan2(s.y - c.y, s.x - c.x), a1 = Math.atan2(e.y - c.y, e.x - c.x)
  let sweep = clockwise ? -norm(a0 - a1) : norm(a1 - a0)
  if (Math.abs(sweep) < 1e-12) sweep = clockwise ? -2 * Math.PI : 2 * Math.PI
  return { shape: mk(arcPts(c, r, a0, sweep), false), radius: r, sweepDeg: sweep / DEG, centre: c }
}

/** Arc through start, end and one point on the arc. */
export function arcFitted(s: Pt, e: Pt, m: Pt): ArcResult | null {
  const d = 2 * (s.x * (e.y - m.y) + e.x * (m.y - s.y) + m.x * (s.y - e.y))
  if (Math.abs(d) < 1e-9) return null
  const s2 = s.x ** 2 + s.y ** 2, e2 = e.x ** 2 + e.y ** 2, m2 = m.x ** 2 + m.y ** 2
  const c = { x: (s2 * (e.y - m.y) + e2 * (m.y - s.y) + m2 * (s.y - e.y)) / d, y: (s2 * (m.x - e.x) + e2 * (s.x - m.x) + m2 * (e.x - s.x)) / d }
  const as = Math.atan2(s.y - c.y, s.x - c.x), ae = Math.atan2(e.y - c.y, e.x - c.x), am = Math.atan2(m.y - c.y, m.x - c.x)
  const ccw = norm(ae - as)
  const sweep = norm(am - as) <= ccw ? ccw : ccw - 2 * Math.PI
  const r = Math.hypot(s.x - c.x, s.y - c.y)
  return { shape: mk(arcPts(c, r, as, sweep), false), radius: r, sweepDeg: sweep / DEG, centre: c }
}

/** Next polyline point from absolute coordinates, polar (angle deg + length) or delta input. */
export function nextPoint(prev: Pt, mode: 'abs' | 'polar' | 'delta', a: number, b: number): Pt {
  if (mode === 'abs') return { x: a, y: b }
  if (mode === 'delta') return { x: prev.x + a, y: prev.y + b }
  return { x: prev.x + b * Math.cos(a * DEG), y: prev.y + b * Math.sin(a * DEG) }
}

// ---------- operations on existing vectors ----------

/**
 * Round sharp corners with an arc of the given radius. Corners are the nodes (or only `nodes`, when given)
 * whose turn exceeds 15°. Corners whose arcs would not fit on their edges are left untouched and counted.
 */
export function fillet(s: Shape, radius: number, nodes?: number[]): { shape: Shape; skipped: number } {
  const n = s.pts.length, P = s.pts
  const info = new Map<number, { t: number; u: Pt; v: Pt; th: number }>()
  const unit = (a: Pt, b: Pt) => { const l = Math.hypot(b.x - a.x, b.y - a.y); return { x: (b.x - a.x) / l, y: (b.y - a.y) / l, l } }
  let skipped = 0
  for (let i = 0; i < n; i++) {
    if (!s.closed && (i === 0 || i === n - 1)) continue
    if (nodes && !nodes.includes(i)) continue
    const B = P[i]!, A = P[(i - 1 + n) % n]!, C = P[(i + 1) % n]!
    const u = unit(B, A), v = unit(B, C)
    if (!isFinite(u.l) || !isFinite(v.l) || u.l < 1e-9 || v.l < 1e-9) continue
    const th = Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y)))
    if (th > Math.PI - 15 * DEG || th < 1e-3) continue
    info.set(i, { t: radius / Math.tan(th / 2), u, v, th })
  }
  const edgeLen = (i: number) => Math.hypot(P[(i + 1) % n]!.x - P[i]!.x, P[(i + 1) % n]!.y - P[i]!.y)
  const bad = new Set<number>()
  for (const [i, f] of info) {
    const prev = (i - 1 + n) % n, next = i
    const shareP = info.has(prev) ? info.get(prev)!.t : 0, shareN = info.has((i + 1) % n) ? info.get((i + 1) % n)!.t : 0
    if (f.t + shareP > edgeLen(prev) + 1e-9 || f.t + shareN > edgeLen(next) + 1e-9) bad.add(i)
  }
  skipped = bad.size
  const out: Pt[] = []
  for (let i = 0; i < n; i++) {
    const f = info.get(i)
    if (!f || bad.has(i)) { out.push(P[i]!); continue }
    const B = P[i]!
    const T1 = { x: B.x + f.u.x * f.t, y: B.y + f.u.y * f.t }, T2 = { x: B.x + f.v.x * f.t, y: B.y + f.v.y * f.t }
    const bis = { x: f.u.x + f.v.x, y: f.u.y + f.v.y }, bl = Math.hypot(bis.x, bis.y)
    const d = radius / Math.sin(f.th / 2)
    const c = { x: B.x + (bis.x / bl) * d, y: B.y + (bis.y / bl) * d }
    const a1 = Math.atan2(T1.y - c.y, T1.x - c.x), a2 = Math.atan2(T2.y - c.y, T2.x - c.x)
    let sw = a2 - a1; while (sw > Math.PI) sw -= 2 * Math.PI; while (sw < -Math.PI) sw += 2 * Math.PI
    out.push(...arcPts(c, radius, a1, sw))
  }
  return { shape: { ...s, id: s.id, pts: out }, skipped }
}

/**
 * Cut sharp corners with a straight segment (chamfer): `d1` along the edge coming into the corner, `d2` along the one leaving it.
 * Same rules as the fillet: only corners turning more than 15° (or the given nodes); corners whose cut would not fit on their edges are left alone and counted.
 */
export function chamfer(s: Shape, d1: number, d2: number = d1, nodes?: number[]): { shape: Shape; skipped: number } {
  const n = s.pts.length, P = s.pts
  const unit = (a: Pt, b: Pt) => { const l = Math.hypot(b.x - a.x, b.y - a.y); return { x: (b.x - a.x) / l, y: (b.y - a.y) / l, l } }
  const info = new Map<number, { u: Pt; v: Pt }>()
  for (let i = 0; i < n; i++) {
    if (!s.closed && (i === 0 || i === n - 1)) continue
    if (nodes && !nodes.includes(i)) continue
    const B = P[i]!, u = unit(B, P[(i - 1 + n) % n]!), v = unit(B, P[(i + 1) % n]!)
    if (!isFinite(u.l) || !isFinite(v.l) || u.l < 1e-9 || v.l < 1e-9) continue
    const th = Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y)))
    if (th > Math.PI - 15 * DEG || th < 1e-3) continue
    info.set(i, { u, v })
  }
  const len = (i: number) => Math.hypot(P[(i + 1) % n]!.x - P[i]!.x, P[(i + 1) % n]!.y - P[i]!.y)
  const bad = new Set<number>()
  for (const i of info.keys()) {
    const prev = (i - 1 + n) % n, nxt = (i + 1) % n
    // edge prev→i holds this corner's d1 and the previous corner's d2; edge i→next holds this d2 and the next corner's d1
    if (d1 + (info.has(prev) ? d2 : 0) > len(prev) + 1e-9 || d2 + (info.has(nxt) ? d1 : 0) > len(i) + 1e-9) bad.add(i)
  }
  const out: Pt[] = []
  for (let i = 0; i < n; i++) {
    const f = info.get(i)
    if (!f || bad.has(i)) { out.push(P[i]!); continue }
    const B = P[i]!
    out.push({ x: B.x + f.u.x * d1, y: B.y + f.u.y * d1 }, { x: B.x + f.v.x * d2, y: B.y + f.v.y * d2 })
  }
  return { shape: { ...s, pts: out }, skipped: bad.size }
}

export type OffsetDir = 'in' | 'out' | 'both'
export type OffsetCorner = 'round' | 'chamfer' | 'sharp'

/** Offset vectors; closed shapes grow/shrink, open ones become a closed outline of half-width `dist`. */
export function offsetVectors(shapes: Shape[], dist: number, dir: OffsetDir, corner: OffsetCorner, maxSharp = dist * 2): Shape[] {
  const join = { round: ClipperLib.JoinType.jtRound, chamfer: ClipperLib.JoinType.jtSquare, sharp: ClipperLib.JoinType.jtMiter }[corner]
  const limit = Math.max(2, maxSharp / Math.max(dist, 1e-9))
  const out: Shape[] = []
  const run = (path: Poly, delta: number, open: boolean) => {
    const co = new ClipperLib.ClipperOffset(limit, 0.05 * SCALE)
    co.AddPath(toC(path), join, open ? (corner === 'round' ? ClipperLib.EndType.etOpenRound : ClipperLib.EndType.etOpenSquare) : ClipperLib.EndType.etClosedPolygon)
    const sol: any[] = []
    co.Execute(sol, delta * SCALE)
    for (const p of sol) if (p.length > 2) out.push(mk(fromC(p), true))
  }
  for (const s of shapes) {
    if (s.pts.length < 2) continue
    if (!s.closed) { run(s.pts, dist, true); continue }
    if (dir !== 'in') run(s.pts, dist, false)
    if (dir !== 'out') run(s.pts, -dist, false)
  }
  return out
}

export function createBorder(shapes: Shape[], gx: number, gy: number): Shape | null {
  const b = bboxOf(shapes)
  return b ? rectangle({ x: b.x0 - gx, y: b.y0 - gy, w: b.x1 - b.x0 + 2 * gx, h: b.y1 - b.y0 + 2 * gy }) : null
}

/** Replace each vector by a circle (diameter from its bbox, or fixed). */
export function toCircles(shapes: Shape[], diameter?: number): Shape[] {
  return shapes.map(s => { const b = bboxOfPts(s.pts), c = centerOf(b); return circle(c, (diameter ?? Math.max(b.x1 - b.x0, b.y1 - b.y0)) / 2) })
}
export function toRectangles(shapes: Shape[], w?: number, h?: number): Shape[] {
  return shapes.map(s => {
    const b = bboxOfPts(s.pts), c = centerOf(b), ww = w ?? b.x1 - b.x0, hh = h ?? b.y1 - b.y0
    return rectangle({ x: c.x - ww / 2, y: c.y - hh / 2, w: ww, h: hh })
  })
}

export const polylineShape = (pts: Pt[], closed: boolean): Shape => mk(pts.map(p => ({ ...p })), closed)
