// Docs: docs/modules/core/toolpath.md
import ClipperLib from 'clipper-lib'
import type { Move, OpKind, OpParams, Poly, Pt, Shape, Toolpath } from './types'
import { computeFaces, defaultAreas } from './faces'
import { fluteLength } from './tools'

const SCALE = 1000
/** Peck drilling and later passes of a contour: the tool comes back down fast (rapid) to this far (mm) above the bottom already cut. */
export const PECK_CLEAR = 0.5
/** Default ramp length as a multiple of the depth per pass: a slope of about 6° (atan 1/10), gentle on light machines. */
export const RAMP_PER_PASS = 10
/**
 * The ramp of a new toolpath: profiles and pockets get RAMP_PER_PASS × pass depth (mm) unless the user gives one; 0 means a
 * vertical plunge (stored as absent, as in files made before 0.20.0); drilling and V-carving have none.
 */
export function rampFor(kind: OpKind, passDepth: number, ramp?: number): number | undefined {
  if (kind === 'drill' || kind === 'vcarve') return undefined
  const r = ramp ?? +(RAMP_PER_PASS * passDepth).toFixed(2)
  return r > 0 ? r : undefined
}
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

/** Signed area of a polygon (counter-clockwise > 0). */
export const area = (p: Poly) => p.reduce((s, a, i) => {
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
 * vertical retract to safeZ. Below the first level (zTop < 0) the same contour was already cut down to zTop there (or to the
 * tab top, at a tab), so the tool comes down in rapid to PECK_CLEAR above it and plunges only the rest.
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
  const m: Move[] = [{ kind: 'rapid', x: first.x, y: first.y, z: p.safeZ }]
  if (o.zTop < 0) {
    const u = wrap(1e-9), cut = o.tabs.some(([a, b]) => u > a && u < b) ? Math.max(o.zTop, o.tabZ) : o.zTop
    if (cut + PECK_CLEAR < p.safeZ) m.push({ kind: 'rapid', x: first.x, y: first.y, z: cut + PECK_CLEAR })
  }
  m.push({ kind: 'plunge', x: first.x, y: first.y, z: zAt(0, 1) })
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

/**
 * The ring turned for the cutting direction (spindle clockwise): climb milling keeps the wall on the right of the travel,
 * conventional on the left. `wallOutside`: the material to keep lies outside the ring (pocket boundary, profile inside a figure).
 */
export function orient(ring: Poly, wallOutside: boolean, dir: OpParams['dir']): Poly {
  const wantCCW = (dir !== 'conv') === wallOutside
  return (area(ring) > 0) === wantCCW ? ring : [...ring].reverse()
}

/** Point at arc length s along a contour. */
function pointAtS(ring: Poly, closed: boolean, s: number): Pt {
  const P = closed ? [...ring, ring[0]!] : ring
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1]!, b = P[i]!, l = Math.hypot(b.x - a.x, b.y - a.y)
    if (s <= l || i === P.length - 1) { const f = l > 0 ? Math.min(1, s / l) : 0; return { x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y) } }
    s -= l
  }
  return P[0]!
}
/** Arc length along a contour of the point nearest to q, and its distance. */
function nearestS(ring: Poly, closed: boolean, q: Pt): { s: number; d: number } {
  const P = closed ? [...ring, ring[0]!] : ring
  let best = { s: 0, d: Infinity }, acc = 0
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1]!, b = P[i]!, dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, l = Math.sqrt(l2)
    const f = l2 > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0
    const d = Math.hypot(a.x + f * dx - q.x, a.y + f * dy - q.y)
    if (d < best.d) best = { s: acc + f * l, d }
    acc += l
  }
  return best
}
/**
 * Split an area (outer boundaries counter-clockwise, holes clockwise) into its separate pieces: each outer boundary with the
 * holes that lie in it (in the smallest outer containing them). Lets V-carving finish one letter before the next.
 */
export function components(polys: Poly[]): Poly[][] {
  const outers = polys.filter(p => area(p) > 0), groups = outers.map(o => [o])
  for (const h of polys.filter(p => area(p) <= 0)) {
    let best = -1
    outers.forEach((o, i) => { if (inPoly(h[0]!, o) && (best < 0 || Math.abs(area(o)) < Math.abs(area(outers[best]!)))) best = i })
    if (best >= 0) groups[best]!.push(h)
  }
  return groups
}

/** The same closed contour, starting at its point nearest to q (inserted on the nearest edge). */
function startNear(ring: Poly, q: Pt): Poly {
  let best = 0, bp: Pt = ring[0]!, bd = Infinity
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!, dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy
    const f = l2 > 0 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2)) : 0
    const p = { x: a.x + f * dx, y: a.y + f * dy }, d = Math.hypot(p.x - q.x, p.y - q.y)
    if (d < bd) { bd = d; best = i; bp = f >= 1 ? b : f <= 0 ? a : p }
  }
  const rest = [...ring.slice(best + 1), ...ring.slice(0, best + 1)].filter(v => v !== bp)
  return [bp, ...rest]
}

/** An interval along a closed contour of length L, split in two where it crosses the start. */
const wrapIv = (a: number, b: number, L: number): [number, number][] =>
  b - a >= L ? [] : a < 0 ? [[a + L, L], [0, b]] : b > L ? [[a, L], [0, b - L]] : [[a, b]]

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
 * Visit items greedily, nearest first: from the tool's position `at()`, emit the item with the smallest `dist`, then go on
 * from wherever that left the tool. `waits(t, rest)` holds an item back while others must come first (a contour before
 * the holes inside it are cut). Greedy nearest neighbour: not the shortest tour, but O(n²) and close for real drawings.
 */
function nearestFirst<T>(items: T[], dist: (t: T, from: Pt) => number, emit: (t: T) => void, at: () => Pt, waits?: (t: T, rest: T[]) => boolean) {
  const rest = [...items]
  while (rest.length) {
    const from = at()
    let best = -1, bd = Infinity
    rest.forEach((t, i) => { if (waits?.(t, rest)) return; const d = dist(t, from); if (best < 0 || d < bd) { best = i; bd = d } })
    if (best < 0) best = 0                                // a cycle of waits cannot happen with real nesting; never stall
    emit(rest.splice(best, 1)[0]!)
  }
}
const nearestVertex = (polys: Poly[], q: Pt) => Math.min(...polys.flatMap(r => r.map(v => Math.hypot(v.x - q.x, v.y - q.y))))

/**
 * What 'auto' means: with one figure inside another the work is the area between them (outer minus inner, i.e. even-odd).
 * Otherwise a pocket still uses even-odd (disjoint figures are each pocketed), while a profile follows each figure on its own.
 */
export function effectiveMulti(p: OpParams, polys: Poly[]) {
  if (p.multi && p.multi !== 'auto') return p.multi
  if (p.kind === 'pocket' || p.kind === 'vcarve') return 'evenodd'
  return hasNesting(polys) ? 'evenodd' : 'separate'
}

/** Trochoid loop radius as a fraction of the tool diameter: the hole and the slot are 2 × 0.1 × Ø wider than the tool. */
export const TROCH_R = 0.1
/** Segments per turn of a helix or trochoid loop. */
const LOOP_SEG = 16

/**
 * Helical entry: circles of radius rt around c from c + (rt, 0) at zTop, down `pitch` per turn to z, then one more turn at
 * z to flatten the bottom. The hole is 2·rt wider than the tool, so chips can leave. ccw = climb (spindle clockwise).
 */
export function helixMoves(c: Pt, rt: number, zTop: number, z: number, pitch: number, ccw: boolean): Move[] {
  const turns = Math.max(1, Math.ceil((zTop - z) / pitch - 1e-9)), n = (turns + 1) * LOOP_SEG, out: Move[] = []
  for (let i = 1; i <= n; i++) {
    const a = (ccw ? 2 : -2) * Math.PI * i / LOOP_SEG
    out.push({ kind: 'feed', x: c.x + rt * Math.cos(a), y: c.y + rt * Math.sin(a), z: zTop + (z - zTop) * Math.min(1, i / (turns * LOOP_SEG)) })
  }
  return out
}

/**
 * Trochoidal cut along a path (a closed one back to its start): the tool runs on circles of radius rt — in the page's
 * frame, each starting and ending at c + (rt, 0) — whose centre c advances along the path at most `step` per turn, so the
 * chip stays thin and the slot is 2·rt wider than the tool. `zAt(s)`: depth with the centre at arc length s (tabs); a
 * change of depth is a vertical move. Starts where `helixMoves` ends (centre = the path's first point).
 */
export function trochoidMoves(path: Poly, closed: boolean, rt: number, step: number, ccw: boolean, zAt: (s: number) => number): Move[] {
  const P = closed ? [...path, path[0]!] : path, cum = [0]
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1]! + Math.hypot(P[i]!.x - P[i - 1]!.x, P[i]!.y - P[i - 1]!.y))
  const L = cum[cum.length - 1]!, loops = Math.max(1, Math.ceil(L / step - 1e-9)), out: Move[] = []
  let seg = 0, z = zAt(0)
  for (let i = 1; i <= loops * LOOP_SEG; i++) {
    const s = (L * i) / (loops * LOOP_SEG), a = (ccw ? 2 : -2) * Math.PI * i / LOOP_SEG
    while (seg < cum.length - 2 && cum[seg + 1]! < s) seg++
    const A = P[seg]!, B = P[seg + 1] ?? A, l = cum[seg + 1]! - cum[seg]!, f = l > 0 ? (s - cum[seg]!) / l : 0
    const q = { x: A.x + f * (B.x - A.x) + rt * Math.cos(a), y: A.y + f * (B.y - A.y) + rt * Math.sin(a) }, zn = zAt(s)
    if (zn !== z) { const o = out[out.length - 1]; if (o) out.push({ kind: zn < z ? 'plunge' : 'feed', x: o.x, y: o.y, z: zn }); z = zn }
    out.push({ kind: 'feed', ...q, z })
  }
  return out
}

export function generate(shapes: Shape[], p: OpParams): Toolpath {
  const r = p.tool.diameter / 2
  const moves: Move[] = []
  // where the tool is: the last move, or the page origin before the first one
  const at = (): Pt => moves.length ? moves[moves.length - 1]! : { x: 0, y: 0 }
  // 'xy' strategy (trochoidal): layers as deep as the cutting length; each entered with a helix and cut with small loops
  // of radius `rt` advancing `step` per turn, in a slot a little wider than the tool (2·rt)
  const xy = p.strategy === 'xy' && (p.kind === 'pocket' || p.kind === 'profile-out' || p.kind === 'profile-in')
  const step = Math.min(r, Math.max(0.01, p.xyStep ?? 0.1 * p.tool.diameter)), rt = Math.max(TROCH_R * p.tool.diameter, step)
  const ccw = p.dir !== 'conv'
  // profiles may go `overcut` mm below the depth (through cuts into the spoilboard); tabs keep their height above `depth`
  const total = p.depth + (p.kind.startsWith('profile') ? Math.max(0, p.overcut ?? 0) : 0)
  const layers = xy ? depthLevels(total, fluteLength(p.tool)) : []
  const pitch = Math.max(0.05, Math.min(p.passDepth, fluteLength(p.tool)))
  const up = () => { const l = moves[moves.length - 1]; if (l && l.z !== p.safeZ) moves.push({ kind: 'rapid', x: l.x, y: l.y, z: p.safeZ }) }
  /** Up to safe Z, over c + (rt, 0), down to zTop, then the helix down to z: a hole 2·rt wider than the tool, around c. */
  const enter = (c: Pt, zTop: number, z: number) => {
    up()
    moves.push({ kind: 'rapid', x: c.x + rt, y: c.y, z: p.safeZ }, { kind: 'plunge', x: c.x + rt, y: c.y, z: zTop }, ...helixMoves(c, rt, zTop, z, pitch, ccw))
  }
  const closed = shapes.filter(s => s.closed && s.pts.length >= 3).map(s => s.pts)
  const levels = depthLevels(total, p.passDepth)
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
    const holes = shapes.filter(s => s.pts.length).map(s => s.closed && s.pts.length >= 3
      ? { x: s.pts.reduce((a, q) => a + q.x, 0) / s.pts.length, y: s.pts.reduce((a, q) => a + q.y, 0) / s.pts.length }
      : s.pts[0]!)
    nearestFirst(holes, (c, q) => Math.hypot(c.x - q.x, c.y - q.y), c => {
      // peck drilling: one plunge per pass depth, out to safe Z to clear the chips, then fast back down to just above the bottom
      moves.push({ kind: 'rapid', x: c.x, y: c.y, z: p.safeZ })
      levels.forEach((z, li) => {
        if (li) moves.push({ kind: 'rapid', x: c.x, y: c.y, z: Math.min(p.safeZ, levels[li - 1]! + PECK_CLEAR) })
        moves.push({ kind: 'plunge', x: c.x, y: c.y, z })
        moves.push({ kind: 'rapid', x: c.x, y: c.y, z: p.safeZ })
      })
    }, at)
  } else if (p.kind === 'vcarve') {
    // V-carve by inward offsets: at distance d from the edge the tip goes down to d / tan(half angle), so the V bit just
    // touches the edge at the surface; narrow strokes are cut to a point, wide ones down to `depth` and then cleared flat
    const tanH = Math.tan(((p.vAngle ?? 60) / 2) * Math.PI / 180), maxD = p.depth, step = Math.max(0.02, p.vStep ?? 0.1)
    const flat = Math.max(step, 1.6 * maxD * tanH)     // at full depth the cone is 2·depth·tan wide: overlap 20 %
    nearestFirst(areas.flatMap(components), nearestVertex, polys => {
      let last: Move | null = null
      for (let d = step, rings = offsetPolys(polys, -d); rings.length; ) {
        const z = -Math.min(d / tanH, maxD), gap = d / tanH >= maxD ? flat : step
        // the contours of one step nearest first; each starts at its point nearest to where the tool is, and when that is
        // close (it usually is: one step inward) the tool feeds straight there instead of going up to safe Z and back
        nearestFirst(rings.filter(g => g.length >= 3), (g, q) => nearestVertex([g], q), ring => {
          let r = orient(ring, area(ring) > 0, p.dir)
          if (last) r = startNear(r, last)
          const mv = ringMoves(r, z, p, true), start = mv[1]!
          if (last && Math.hypot(start.x - last.x, start.y - last.y) <= 2 * gap + 1e-9) {
            moves.pop()                                    // the previous contour's retract
            moves.push({ kind: 'feed', x: start.x, y: start.y, z: start.z }, ...mv.slice(2))
          } else moves.push(...mv)
          last = moves[moves.length - 2]!
        }, at)
        d += gap
        rings = offsetPolys(polys, -d)
      }
    }, at)
  } else if (p.kind === 'pocket') {
    // rings: outer boundaries (counter-clockwise) have the wall outside, islands (clockwise) inside
    const allow = Math.max(0, p.allowance ?? 0), fdir = p.finishDir ?? p.dir, laps = (allow > 0 ? 1 : 0) + (p.springPass ? 1 : 0)
    // each ring starts at its point nearest to the tool, and the rings of one offset are taken nearest first
    const lap = (ring: Poly, z: number, o: RingOpts, dir = p.dir) => { if (ring.length > 2) moves.push(...ringMoves(startNear(orient(ring, area(ring) > 0, dir), at()), z, p, true, o)) }
    const laps1 = (rings: Poly[], z: number, o: RingOpts, dir = p.dir) => nearestFirst(rings, (g, q) => nearestVertex([g], q), g => lap(g, z, o, dir), at)
    // one separate piece at a time (an outline with its islands), all its levels, nearest piece first
    const pieces = areas.flatMap(a => (a.length > 1 ? components(a) : [a]))
    nearestFirst(pieces, nearestVertex, polys => {
      // trochoidal: centre lines from the wall inwards, S apart (each slot 2·rt + D wide overlaps the next by 0.2·D); where
      // the next one vanishes but the middle is still wider than a slot, one more line half a slot further in
      const W = p.tool.diameter + 2 * rt, S = W - 0.2 * p.tool.diameter
      const lev: Poly[][] = []
      if (xy) for (let g = offsetPolys(polys, -r - rt - allow).filter(q => q.length > 2); g.length; ) {
        lev.push(g)
        const next = offsetPolys(g, -S).filter(q => q.length > 2)
        const extra = offsetPolys(g, -W / 2).filter(h => h.length > 2 && area(h) > 0 && !next.some(q => area(q) > 0 && inPoly(q[0]!, h)))
        g = [...next, ...extra]
      }
      if (lev.length) {
        // inside out: a line with no line inside it is entered with a helix; the others are reached from the previous one
        // by a short trochoidal link (or a helix when that one is far), so the tool always cuts into a slot
        const seed = lev.map((g, k) => g.map(q => area(q) > 0 && !(lev[k + 1] ?? []).some(h => area(h) > 0 && inPoly(h[0]!, q))))
        layers.forEach((zb, li) => {
          const zTop = li ? layers[li - 1]! : 0
          let c: Pt | null = null                          // centre of the last loop
          for (let k = lev.length - 1; k >= 0; k--) nearestFirst(lev[k]!.map((g, i) => ({ g, seed: seed[k]![i]! })), (x, q) => nearestVertex([x.g], q), x => {
            const ring = startNear(orient(x.g, area(x.g) > 0, p.dir), c ?? at()), s0 = ring[0]!
            if (x.seed || !c || Math.hypot(s0.x - c.x, s0.y - c.y) > 1.5 * S) enter(s0, zTop, zb)
            else moves.push(...trochoidMoves([c, s0], false, rt, step, ccw, () => zb))
            moves.push(...trochoidMoves(ring, true, rt, step, ccw, () => zb))
            c = s0
          }, at)
          up()
        })
      } else levels.forEach((z, li) => {
        const o: RingOpts = { ...NO_EXTRAS, zTop: li ? levels[li - 1]! : 0, ramp: p.ramp ?? 0 }
        let rings = offsetPolys(polys, -r - allow)
        while (rings.length) {
          laps1(rings, z, o)
          rings = offsetPolys(rings, -p.stepover * p.tool.diameter)
        }
      })
      // finishing lap on the walls (allowance), then the spring pass: same contour, full depth, finishing direction
      for (let k = 0; k < laps; k++) laps1(offsetPolys(polys, -r), -p.depth, NO_EXTRAS, fdir)
    }, at)
  } else {
    const delta = p.kind === 'profile-out' ? r : p.kind === 'profile-in' ? -r : 0
    const allow = delta ? Math.max(0, p.allowance ?? 0) : 0
    // `src`: index of the contour a ring comes from (in `srcs`), so each contour is finished before the tool moves on
    type Ring = { ring: Poly; closed: boolean; src: number }
    const srcs: { pts: Poly; closed: boolean }[] = delta === 0 ? shapes.map(s => ({ pts: s.pts, closed: s.closed })) : areas.flat().map(c => ({ pts: c, closed: true }))
    // Holes (clockwise contours) offset the opposite way so the tool stays on the same side of the material; a ring that
    // shrank from its contour has the wall outside. On the line (delta 0) the drawing's own direction is kept.
    const ringsAt = (d: number, dir = p.dir): Ring[] => {
      const out: Ring[] = []
      if (d === 0) srcs.forEach((s, i) => out.push({ ring: s.pts, closed: s.closed, src: i }))
      else srcs.forEach(({ pts: c }, i) => {
        const s = area(c) > 0 ? d : -d
        offsetPolys([c], s).forEach(o => out.push({ ring: orient(o, s < 0, dir), closed: true, src: i }))
      })
      return out
    }
    // finishing laps: one for the allowance, one more for the spring pass, in the finishing direction
    const fdir = p.finishDir ?? p.dir, laps = (allow > 0 ? 1 : 0) + (p.springPass ? 1 : 0)
    const rough = ringsAt(delta + Math.sign(delta) * allow)
    const finish = allow > 0 || (laps && fdir !== p.dir) ? ringsAt(delta, fdir) : rough
    // tabs: only when they are lower than the full depth; passes above the tab top cut the whole contour
    const tabH = p.tabHeight ?? 0, useTabs = (p.tabs ?? 0) >= 1 && tabH > 0 && tabH < p.depth, tabZ = -p.depth + tabH
    const finTabs = finish.map(({ ring, closed: c }) => useTabs ? tabIntervals(perimeter(ring, c), p.tabs!, p.tabWidth ?? 0, p.tool.diameter) : [])
    // roughing rings lift where the finishing lap does (nearest point), so the finishing lap never cuts through a tab
    const len = (p.tabWidth ?? 0) + p.tool.diameter
    const centres = finish.flatMap((f, i) => finTabs[i]!.map(([a, b]) => pointAtS(f.ring, f.closed, (a + b) / 2)))
    const roughTabs = rough === finish ? finTabs : rough.map(({ ring, closed: c }) => {
      const L = perimeter(ring, c)
      return centres.map(q => nearestS(ring, c, q)).filter(n => n.d <= allow + 0.01).flatMap(n => wrapIv(n.s - len / 2, n.s + len / 2, L))
    })
    // one contour at a time, all its passes and finishing laps, nearest first; a closed contour waits while a contour
    // inside it is still to cut, so holes are cut before the outline that frees the part
    const inside = (a: number, b: number) => srcs[a]!.closed && srcs[b]!.closed && Math.abs(area(srcs[a]!.pts)) < Math.abs(area(srcs[b]!.pts)) && inPoly(srcs[a]!.pts[0]!, srcs[b]!.pts)
    const entry = (k: number, q: Pt) => Math.min(Infinity, ...rough.filter(g => g.src === k && g.ring.length).map(g => Math.hypot(g.ring[0]!.x - q.x, g.ring[0]!.y - q.y)))
    // trochoidal: the loops' centre line rt beyond the roughing contour, so the slot's inner edge is on it; one helix per layer
    // at the start (moved past a tab), tabs widened by rt (the loops reach that far along the line)
    const lines = xy ? ringsAt(delta + Math.sign(delta) * (allow + rt)) : []
    const tabsNear = (ring: Poly) => { const L = perimeter(ring, true); return centres.map(q => nearestS(ring, true, q)).filter(n => n.d <= allow + rt + 0.01).flatMap(n => wrapIv(n.s - len / 2 - rt, n.s + len / 2 + rt, L)) }
    nearestFirst(srcs.map((_, k) => k), entry, k => {
      const mine = lines.filter(g => g.src === k && g.ring.length > 2)
      if (mine.length) for (const g of mine) {
        let ring = startNear(g.ring, at()), tabs = tabsNear(ring)
        const inTab = tabs.find(([a, b]) => a <= 1e-9 && b > 0)
        if (inTab) { ring = startNear(ring, pointAtS(ring, true, inTab[1] + 0.01)); tabs = tabsNear(ring) }
        layers.forEach((zb, li) => {
          enter(ring[0]!, li ? layers[li - 1]! : 0, zb)
          moves.push(...trochoidMoves(ring, true, rt, step, ccw, s => tabs.some(([a, b]) => s > a && s < b) ? Math.max(zb, tabZ) : zb))
        })
        up()
      } else levels.forEach((z, li) => rough.forEach(({ ring, closed: c, src }, ri) => {
        if (src === k && ring.length > 1) moves.push(...ringMoves(ring, z, p, c, { zTop: li ? levels[li - 1]! : 0, ramp: p.ramp ?? 0, tabs: roughTabs[ri]!, tabZ }))
      }))
      for (let n = 0; n < laps; n++) finish.forEach(({ ring, closed: c, src }, ri) => {
        if (src === k && ring.length > 1) moves.push(...ringMoves(ring, -total, p, c, { ...NO_EXTRAS, tabs: finTabs[ri]!, tabZ }))
      })
    }, at, (k, rest) => rest.some(j => j !== k && inside(j, k)))
  }
  if (moves.length) {
    const last = moves[moves.length - 1]!
    if (last.z !== p.safeZ) moves.push({ kind: 'rapid', x: last.x, y: last.y, z: p.safeZ })
  }
  return { name: p.kind, tool: p.tool, moves }
}
