// Docs: docs/modules/core/sim.md
// Machining time and tool position over time, for the estimate and the on-canvas simulation.
import type { Move } from './types'

/** Rapid traverse rate assumed for the time estimate, mm/min (a typical hobby router; real machines differ). */
export const RAPID_FEED = 5000

/** `vTan`: tangent of a V bit's half angle; `ball`: ball nose; neither = flat end mill. `drill`, `flutes` and `fluteLen` only shape the 3D tool. */
export interface SimPath { moves: Move[]; diameter: number; feed: number; plunge: number; vTan?: number; ball?: boolean; drill?: boolean; flutes?: number; fluteLen?: number }
/** ends[k][i]: minutes from the start of the job at which the tool reaches move i of path k. */
export interface Sim { paths: SimPath[]; ends: number[][]; total: number }
export interface ToolPos { k: number; i: number; pos: Move }

/** Rapids at RAPID_FEED, plunges (and straight-down moves) at the plunge rate, everything else at the cutting feed. */
function rate(p: SimPath, a: Move, b: Move) {
  if (b.kind === 'rapid') return RAPID_FEED
  if (b.kind === 'plunge' || (a.x === b.x && a.y === b.y && b.z < a.z)) return p.plunge || p.feed
  return p.feed
}

/** Timeline of the paths machined one after the other; the travel between two paths counts in the second one. A zero feed adds no time. */
export function simulate(paths: SimPath[]): Sim {
  let t = 0, prev: Move | null = null
  const ends = paths.map(p => p.moves.map(b => {
    if (prev) { const r = rate(p, prev, b); if (r > 0) t += Math.hypot(b.x - prev.x, b.y - prev.y, b.z - prev.z) / r }
    prev = b; return t
  }))
  return { paths, ends, total: t }
}

/** The tool at `time` (minutes, clamped to the job): path k, move i it is travelling to, and its position on the way. Null when there are no moves. */
export function toolAt(s: Sim, time: number): ToolPos | null {
  let last = -1
  s.paths.forEach((p, k) => { if (p.moves.length) last = k })
  for (let k = 0; k <= last; k++) {
    const e = s.ends[k]!, m = s.paths[k]!.moves
    if (!e.length || (k < last && time > e[e.length - 1]!)) continue
    let lo = 0, hi = e.length - 1
    while (lo < hi) { const mid = (lo + hi) >> 1; if (e[mid]! < time) lo = mid + 1; else hi = mid }
    const b = m[lo]!
    if (lo === 0) return { k, i: 0, pos: { ...b } }
    const a = m[lo - 1]!, d = e[lo]! - e[lo - 1]!, f = d > 0 ? Math.min(1, Math.max(0, (time - e[lo - 1]!) / d)) : 1
    return { k, i: lo, pos: { kind: b.kind, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f } }
  }
  return null
}
