// Docs: docs/modules/core/toolpath.md
import ClipperLib from 'clipper-lib'
import type { Move, OpParams, Poly, Pt, Shape, Toolpath } from './types'
import { computeFaces, defaultAreas } from './faces'

const SCALE = 1000
export const toC = (p: Poly) => p.map(q => ({ X: Math.round(q.x * SCALE), Y: Math.round(q.y * SCALE) }))
export const fromC = (p: { X: number; Y: number }[]): Poly => p.map(q => ({ x: q.X / SCALE, y: q.Y / SCALE }))

/** Offset closed polygons by delta (mm). Positive grows, negative shrinks. */
export function offsetPolys(polys: Poly[], delta: number): Poly[] {
  const co = new ClipperLib.ClipperOffset(2, 0.05 * SCALE)
  co.AddPaths(polys.map(toC), ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon)
  const out: any[] = []
  co.Execute(out, delta * SCALE)
  return out.map(fromC)
}

const area = (p: Poly) => p.reduce((s, a, i) => {
  const b = p[(i + 1) % p.length]!
  return s + (a.x * b.y - b.x * a.y)
}, 0) / 2

/** Depth levels from the surface (z=0) down to -depth in steps of passDepth. */
export function depthLevels(depth: number, pass: number): number[] {
  const n = Math.max(1, Math.ceil(depth / pass - 1e-9))
  return Array.from({ length: n }, (_, i) => -Math.min(depth, (i + 1) * (depth / n)))
}

/** Extras of one pass around a contour: ramp entry from zTop, and the tabs' Z (tab intervals are in mm along the contour). */
export interface RingOpts { zTop: number; ramp: number; tabs: [number, number][]; tabZ: number }
const NO_EXTRAS: RingOpts = { zTop: 0, ramp: 0, tabs: [], tabZ: 0 }

/**
 * One pass at depth z around a contour, walked by arc length s. A closed contour with a ramp descends from zTop to z over
 * s ∈ [0, ramp], then runs a full lap s ∈ [ramp, ramp + L] (which re-cuts the ramped stretch at full depth). Inside a tab
 * interval Z is held at tabZ when the pass is deeper; the lift and the drop are vertical moves at the tab edges.
 * Without ramp and tabs the moves are: rapid over the start, plunge, one feed per vertex (back to the start if closed),
 * vertical retract to safeZ.
 */
function ringMoves(ring: Poly, z: number, p: OpParams, closed: boolean, o: RingOpts = NO_EXTRAS): Move[] {
  const P = closed ? [...ring, ring[0]!] : ring
  const cum = [0]
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1]! + Math.hypot(P[i]!.x - P[i - 1]!.x, P[i]!.y - P[i - 1]!.y))
  const L = cum[cum.length - 1]!
  const ramp = closed && L > 0 ? Math.min(Math.max(0, o.ramp), L) : 0
  const end = ramp + L
  const wrap = (s: number) => (closed && L > 0 ? s - Math.floor(s / L) * L : Math.min(s, L))
  let seg = 0
  const at = (s: number): Pt => {             // breakpoints come in increasing s, so the segment search only moves forward (wraps once)
    const t = wrap(s)
    if (t < cum[seg]!) seg = 0
    while (seg < cum.length - 2 && cum[seg + 1]! < t) seg++
    const a = P[seg]!, b = P[seg + 1] ?? a, len = cum[seg + 1]! - cum[seg]!, f = len > 0 ? (t - cum[seg]!) / len : 0
    return f === 0 ? a : f === 1 ? b : { x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y) }
  }
  // Z just before (side −1) or just after (side +1) the point at s
  const zAt = (s: number, side: -1 | 1) => {
    let zz = ramp > 0 && s + side * 1e-9 < ramp ? o.zTop + (z - o.zTop) * (Math.max(0, s) / ramp) : z
    if (o.tabZ > zz) { const u = wrap(s + side * 1e-9); if (o.tabs.some(([a, b]) => u > a && u < b)) zz = o.tabZ }
    return zz
  }
  // breakpoints: every vertex, every tab edge and the end of the ramp, over the whole walk [0, end]
  const bp: number[] = []
  const laps = closed && L > 0 ? Math.ceil(end / L) : 1
  for (let k = 0; k < laps; k++) {
    for (let i = 1; i < cum.length; i++) bp.push(cum[i]! + k * L)
    for (const [a, b] of o.tabs) bp.push(a + k * L, b + k * L)
  }
  if (ramp > 0) bp.push(ramp)
  const pts = [...new Set(bp.filter(s => s > 1e-9 && s < end - 1e-9).map(s => +s.toFixed(9)))].sort((a, b) => a - b)
  pts.push(end)
  const first = P[0]!
  const m: Move[] = [{ kind: 'rapid', x: first.x, y: first.y, z: p.safeZ }, { kind: 'plunge', x: first.x, y: first.y, z: zAt(0, 1) }]
  for (const s of pts) {
    const q = at(s), zl = zAt(s, -1), zr = zAt(s, 1)
    m.push({ kind: 'feed', x: q.x, y: q.y, z: zl })
    if (s < end && Math.abs(zr - zl) > 1e-9) m.push({ kind: zr < zl ? 'plunge' : 'feed', x: q.x, y: q.y, z: zr })
  }
  // straight up before travelling: the next contour starts elsewhere (inner pocket ring, after a ramp), and a rapid that
  // climbed while moving sideways would drag the tool through uncut material
  const last = m[m.length - 1]!
  m.push({ kind: 'rapid', x: last.x, y: last.y, z: p.safeZ })
  return m
}

/** Tab intervals (mm along a contour of length L): n bridges of `width` material, evenly spaced; none if they do not fit. */
export function tabIntervals(L: number, n: number, width: number, diameter: number): [number, number][] {
  const len = width + diameter
  if (!(n >= 1) || !(width > 0) || n * len >= L) return []
  return Array.from({ length: Math.floor(n) }, (_, k) => { const c = ((k + 0.5) * L) / n; return [c - len / 2, c + len / 2] as [number, number] })
}

const perimeter = (ring: Poly, closed: boolean) => {
  let l = 0
  for (let i = 1; i < ring.length; i++) l += Math.hypot(ring[i]!.x - ring[i - 1]!.x, ring[i]!.y - ring[i - 1]!.y)
  if (closed && ring.length > 1) l += Math.hypot(ring[0]!.x - ring[ring.length - 1]!.x, ring[0]!.y - ring[ring.length - 1]!.y)
  return l
}

/** Combine closed polygons into one area: their intersection, union, or even-odd fill (nested figures become holes / islands). */
export function regionOf(polys: Poly[], mode: 'intersect' | 'union' | 'evenodd'): Poly[] {
  if (!polys.length) return []
  const { PolyType: PT, ClipType: CT, PolyFillType: FT } = ClipperLib
  const run = (build: (c: any) => void, clip: number, fill: number): any[] => {
    const c = new ClipperLib.Clipper(); build(c)
    const sol: any[] = []; c.Execute(clip, sol, fill, fill); return sol
  }
  let out: any[]
  if (mode === 'union') out = run(c => c.AddPaths(polys.map(toC), PT.ptSubject, true), CT.ctUnion, FT.pftNonZero)
  else if (mode === 'evenodd') out = run(c => c.AddPaths(polys.map(toC), PT.ptSubject, true), CT.ctUnion, FT.pftEvenOdd)
  else {
    out = [toC(polys[0]!)]
    for (const next of polys.slice(1)) { const acc = out; out = run(c => { c.AddPaths(acc, PT.ptSubject, true); c.AddPath(toC(next), PT.ptClip, true) }, CT.ctIntersection, FT.pftNonZero) }
  }
  return out.map(fromC)
}

const inPoly = (pt: { x: number; y: number }, poly: Poly) => {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}
/** True when some figure lies entirely inside another one. */
export const hasNesting = (polys: Poly[]) => polys.some((a, i) => polys.some((b, j) => i !== j && a.every(q => inPoly(q, b))))

/**
 * What 'auto' means: with one figure inside another the work is the area between them (outer minus inner, i.e. even-odd).
 * Otherwise a pocket still uses even-odd (disjoint figures are each pocketed), while a profile follows each figure on its own.
 */
export function effectiveMulti(p: OpParams, polys: Poly[]) {
  if (p.multi && p.multi !== 'auto') return p.multi
  if (p.kind === 'pocket') return 'evenodd'
  return hasNesting(polys) ? 'evenodd' : 'separate'
}

export function generate(shapes: Shape[], p: OpParams): Toolpath {
  const r = p.tool.diameter / 2
  const moves: Move[] = []
  const closed = shapes.filter(s => s.closed && s.pts.length >= 3).map(s => s.pts)
  const levels = depthLevels(p.depth, p.passDepth)
  const mode = effectiveMulti(p, closed)
  // the area(s) to work on: each figure separately, or the combination of all of them
  let areas: Poly[][]
  if (mode === 'areas') {
    // the areas the user picked (Tab / click), merged so the tool does not cut a wall between two neighbouring chosen areas
    const faces = computeFaces(closed), chosen = new Set(p.areas ?? defaultAreas(faces))
    const paths = faces.filter((_, i) => chosen.has(i)).flatMap(f => f.paths)
    areas = paths.length ? [regionOf(paths, 'union')] : []
  } else areas = mode === 'separate' || closed.length < 2 ? closed.map(c => [c]) : [regionOf(closed, mode)]

  if (p.kind === 'drill') {
    for (const s of shapes) {
      const c = s.closed && s.pts.length >= 3
        ? { x: s.pts.reduce((a, q) => a + q.x, 0) / s.pts.length, y: s.pts.reduce((a, q) => a + q.y, 0) / s.pts.length }
        : s.pts[0]!
      moves.push({ kind: 'rapid', x: c.x, y: c.y, z: p.safeZ })
      for (const z of levels) {
        moves.push({ kind: 'plunge', x: c.x, y: c.y, z })
        moves.push({ kind: 'rapid', x: c.x, y: c.y, z: p.safeZ })
      }
    }
  } else if (p.kind === 'pocket') {
    for (const polys of areas) levels.forEach((z, li) => {
      const o: RingOpts = { ...NO_EXTRAS, zTop: li ? levels[li - 1]! : 0, ramp: p.ramp ?? 0 }
      let rings = offsetPolys(polys, -r)
      while (rings.length) {
        for (const ring of rings) if (ring.length > 2) moves.push(...ringMoves(ring, z, p, true, o))
        rings = offsetPolys(rings, -p.stepover * p.tool.diameter)
      }
    })
  } else {
    const delta = p.kind === 'profile-out' ? r : p.kind === 'profile-in' ? -r : 0
    // Holes (clockwise contours) offset the opposite way so the tool stays on the same side of the material.
    const rings: { ring: Poly; closed: boolean }[] = []
    if (delta === 0) shapes.forEach(s => rings.push({ ring: s.pts, closed: s.closed }))
    else for (const polys of areas) for (const c of polys) offsetPolys([c], area(c) > 0 ? delta : -delta).forEach(o => rings.push({ ring: o, closed: true }))
    // tabs: only when they are lower than the full depth; passes above the tab top cut the whole contour
    const tabH = p.tabHeight ?? 0, useTabs = (p.tabs ?? 0) >= 1 && tabH > 0 && tabH < p.depth
    const tabsOf = rings.map(({ ring, closed: c }) => useTabs ? tabIntervals(perimeter(ring, c), p.tabs!, p.tabWidth ?? 0, p.tool.diameter) : [])
    levels.forEach((z, li) => rings.forEach(({ ring, closed: c }, ri) => {
      if (ring.length > 1) moves.push(...ringMoves(ring, z, p, c, { zTop: li ? levels[li - 1]! : 0, ramp: p.ramp ?? 0, tabs: tabsOf[ri]!, tabZ: -p.depth + tabH }))
    }))
  }
  if (moves.length) {
    const last = moves[moves.length - 1]!
    if (last.z !== p.safeZ) moves.push({ kind: 'rapid', x: last.x, y: last.y, z: p.safeZ })
  }
  return { name: p.kind, tool: p.tool, moves }
}
