// Docs: docs/modules/core/toolpath.md
import ClipperLib from 'clipper-lib'
import type { Move, OpParams, Poly, Shape, Toolpath } from './types'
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

function ringMoves(ring: Poly, z: number, p: OpParams, closed: boolean): Move[] {
  const first = ring[0]!
  const m: Move[] = [
    { kind: 'rapid', x: first.x, y: first.y, z: p.safeZ },
    { kind: 'plunge', x: first.x, y: first.y, z },
  ]
  for (const q of ring.slice(1)) m.push({ kind: 'feed', x: q.x, y: q.y, z })
  if (closed) m.push({ kind: 'feed', x: first.x, y: first.y, z })
  return m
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
    for (const polys of areas) for (const z of levels) {
      let rings = offsetPolys(polys, -r)
      while (rings.length) {
        for (const ring of rings) if (ring.length > 2) moves.push(...ringMoves(ring, z, p, true))
        rings = offsetPolys(rings, -p.stepover * p.tool.diameter)
      }
    }
  } else {
    const delta = p.kind === 'profile-out' ? r : p.kind === 'profile-in' ? -r : 0
    // Holes (clockwise contours) offset the opposite way so the tool stays on the same side of the material.
    const rings: { ring: Poly; closed: boolean }[] = []
    if (delta === 0) shapes.forEach(s => rings.push({ ring: s.pts, closed: s.closed }))
    else for (const polys of areas) for (const c of polys) offsetPolys([c], area(c) > 0 ? delta : -delta).forEach(o => rings.push({ ring: o, closed: true }))
    for (const z of levels) for (const { ring, closed: c } of rings) if (ring.length > 1) moves.push(...ringMoves(ring, z, p, c))
  }
  if (moves.length) {
    const last = moves[moves.length - 1]!
    moves.push({ kind: 'rapid', x: last.x, y: last.y, z: p.safeZ })
  }
  return { name: p.kind, tool: p.tool, moves }
}
