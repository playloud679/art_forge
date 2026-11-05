// Docs: docs/modules/core/stock.md
// The material block as a height map, carved by a flat (cylindrical) end mill, for the 3D view.
import { toolAt, type Sim } from './sim'
import type { Move } from './types'

/**
 * Block of w × h × t mm; heights z (0 = top, −t = bottom) on (nx+2) × (ny+2) vertices: the cell centres plus a ring all round
 * fixed at −t, which draws the sides of the block. Index of cell (cx, cy) = (cy + 1) * (nx + 2) + cx + 1.
 */
export interface Stock { w: number; h: number; t: number; cell: number; nx: number; ny: number; z: Float32Array }

/**
 * A block with cells no smaller than `minCell` mm, at most about `maxCells` cells and at most `maxSide` vertices a side
 * (the 3D view keeps the heights in a texture; WebGL2 guarantees 2048, every desktop GPU 4096).
 */
export function makeStock(w: number, h: number, t: number, maxCells = 1_000_000, minCell = 0.05, maxSide = 4096): Stock {
  const cell = Math.max(minCell, Math.sqrt((w * h) / maxCells), w / (maxSide - 2), h / (maxSide - 2))
  const nx = Math.max(1, Math.ceil(w / cell)), ny = Math.max(1, Math.ceil(h / cell))
  const st: Stock = { w, h, t, cell, nx, ny, z: new Float32Array((nx + 2) * (ny + 2)) }
  resetStock(st)
  return st
}

/** Uncut block. */
export function resetStock(st: Stock) {
  const W = st.nx + 2, z = st.z
  z.fill(0)
  for (let x = 0; x < W; x++) { z[x] = -st.t; z[(st.ny + 1) * W + x] = -st.t }
  for (let y = 0; y < st.ny + 2; y++) { z[y * W] = -st.t; z[y * W + W - 1] = -st.t }
}

/**
 * Sweep a tool of radius r along a → b (straight line, z linear), never below the bottom of the block; moves above the
 * surface cut nothing. Flat end mill: each cell whose centre the tool reaches goes down to the lowest Z of the stretch of the
 * move within r of it. V bit (`vTan` = tangent of the half angle): the cone's surface over the cell, ρ / vTan above the tip,
 * where ρ is the cell's distance from the move (taken at the nearest point; exact for level moves and plunges). Ball nose
 * (`ball`): the sphere's surface, tip Z + r − √(r² − ρ²), the same way.
 */
export function carve(st: Stock, a: Move, b: Move, r: number, vTan = 0, ball = false) {
  if (Math.min(a.z, b.z) >= 0 || r <= 0) return
  const { cell, nx, ny, z } = st, W = nx + 2
  const dx = b.x - a.x, dy = b.y - a.y, A = dx * dx + dy * dy, r2 = r * r
  const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - r) / cell)), x1 = Math.min(nx - 1, Math.floor((Math.max(a.x, b.x) + r) / cell))
  const y0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - r) / cell)), y1 = Math.min(ny - 1, Math.floor((Math.max(a.y, b.y) + r) / cell))
  for (let cy = y0; cy <= y1; cy++) {
    const py = (cy + 0.5) * cell - a.y
    for (let cx = x0; cx <= x1; cx++) {
      const px = (cx + 0.5) * cell - a.x
      if (vTan > 0 || ball) {
        const f = A < 1e-12 ? 0 : Math.max(0, Math.min(1, (dx * px + dy * py) / A)), rho = Math.hypot(px - f * dx, py - f * dy)
        if (rho > r) continue
        const tip = A < 1e-12 ? Math.min(a.z, b.z) : a.z + (b.z - a.z) * f
        const zc = Math.max(-st.t, tip + (ball ? r - Math.sqrt(r * r - rho * rho) : rho / vTan)), i = (cy + 1) * W + cx + 1
        if (zc < z[i]!) z[i] = zc
        continue
      }
      // the part s ∈ [lo, hi] of the move (a + s·(b − a)) within r of the cell centre: |s·d − p|² ≤ r²
      const C = px * px + py * py - r2
      let lo = 0, hi = 1
      if (A < 1e-12) { if (C > 0) continue }
      else {
        const B = dx * px + dy * py, disc = B * B - A * C
        if (disc < 0) continue
        const q = Math.sqrt(disc)
        lo = Math.max(0, (B - q) / A); hi = Math.min(1, (B + q) / A)
        if (lo > hi) continue
      }
      const zc = Math.max(-st.t, Math.min(a.z + (b.z - a.z) * lo, a.z + (b.z - a.z) * hi))
      const i = (cy + 1) * W + cx + 1
      if (zc < z[i]!) z[i] = zc
    }
  }
}

/** Carves a stock along a simulation, incrementally as time moves forward (going back starts over from the uncut block). */
export class Carver {
  private k = 0; private i = 1; private last = -1
  constructor(public st: Stock, public sim: Sim) {}
  /** The tool at `time`, after carving everything machined up to then. */
  to(time: number) {
    const s = this.sim
    if (time < this.last) { resetStock(this.st); this.k = 0; this.i = 1 }
    this.last = time
    const at = toolAt(s, time)
    if (!at) return null
    // whole moves done since the last call; move i goes from moves[i-1] to moves[i]
    for (; this.k <= at.k; this.k++, this.i = 1) {
      const p = s.paths[this.k]!, m = p.moves, end = this.k < at.k ? m.length : at.i, r = p.diameter / 2
      for (; this.i < end; this.i++) carve(this.st, m[this.i - 1]!, m[this.i]!, r, p.vTan, p.ball)
      if (this.k === at.k) break
    }
    // the move under way, up to the tool (carved again, deeper, on later calls)
    if (at.i > 0) { const p = s.paths[at.k]!; carve(this.st, p.moves[at.i - 1]!, at.pos, p.diameter / 2, p.vTan, p.ball) }
    return at
  }
}
