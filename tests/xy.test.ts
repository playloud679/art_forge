import { expect, test } from 'vitest'
import { generate, helixMoves, trochoidMoves, TROCH_R } from '../src/core/toolpath'
import { carve, makeStock } from '../src/core/stock'
import { cutData, fluteLength, materialById } from '../src/core/tools'
import type { Move, OpParams, Shape } from '../src/core/types'

const tool = { name: 'EM6', diameter: 6, spindle: 12000, feed: 1000, plunge: 300, fluteLen: 12 }
const square: Shape = { id: 1, closed: true, pts: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 50 }] }
const xy = (kind: OpParams['kind'], depth: number, extra: Partial<OpParams> = {}): OpParams =>
  ({ kind, tool, depth, passDepth: 2, safeZ: 5, stepover: 0.4, strategy: 'xy', xyStep: 0.6, ...extra })
/** Distance from the square's outline (positive inside and outside). */
const dSq = (x: number, y: number) => {
  const dx = Math.max(-x, 0, x - 50), dy = Math.max(-y, 0, y - 50)
  return dx || dy ? Math.hypot(dx, dy) : Math.min(x, 50 - x, y, 50 - y)
}
const carved = (m: Move[], w = 50, h = 50) => {
  const st = makeStock(w, h, 22, 1e9, 0.25)
  for (let i = 1; i < m.length; i++) carve(st, m[i - 1]!, m[i]!, 3)
  return st
}

test('helix: from zTop down one pitch per turn, then a flat turn; a hole wider than the tool', () => {
  const h = helixMoves({ x: 0, y: 0 }, 0.6, 0, -5, 2, true)
  expect(h.length).toBe(4 * 16)                                   // 3 turns down + 1 flat
  expect(h[h.length - 1]).toMatchObject({ z: -5 }); expect(h[h.length - 1]!.x).toBeCloseTo(0.6)
  for (const q of h) expect(Math.hypot(q.x, q.y)).toBeCloseTo(0.6)
  expect(h[15]!.z).toBeCloseTo(-5 / 3); expect(h[3]!.y).toBeGreaterThan(0)        // counter-clockwise
})

test('trochoid: loops of radius rt whose centre advances at most step per turn, back to the start', () => {
  const t = trochoidMoves([{ x: 0, y: 0 }, { x: 10, y: 0 }], false, 1, 0.5, true, () => -3)
  expect(t.length).toBe(20 * 16)
  expect(t[t.length - 1]!.x).toBeCloseTo(11); expect(t[t.length - 1]!.y).toBeCloseTo(0)
  expect(Math.max(...t.map(q => q.y))).toBeCloseTo(1); expect(Math.min(...t.map(q => q.y))).toBeCloseTo(-1)
})

test('xy profile: helix at the start, loops along the wall, slot 1.2 × Ø, wall exact, through the whole flute at once', () => {
  const m = generate([square], xy('profile-out', 10)).moves, cut = m.filter(q => q.kind === 'feed')
  const rt = TROCH_R * 6
  expect(Math.min(...m.map(q => q.z))).toBeCloseTo(-10)
  expect(Math.min(...cut.map(q => dSq(q.x, q.y)))).toBeCloseTo(3, 1)            // the tool edge reaches the wall exactly
  expect(Math.max(...cut.map(q => dSq(q.x, q.y)))).toBeLessThan(3 + 2 * rt + 0.05)
  const zs = new Set(cut.map(q => +q.z.toFixed(4)))
  expect(zs.has(-10)).toBe(true)
  expect(cut.filter(q => q.z > -10 + 1e-6).length).toBeLessThan(6 * 16)          // only the helix is above the bottom
  // the part is not touched, the slot is cut through around it
  const st = carved(m.map(q => ({ ...q, x: q.x + 10, y: q.y + 10 })), 70, 70), W = st.nx + 2
  const z = (x: number, y: number) => st.z[(Math.floor((y + 10) / st.cell) + 1) * W + Math.floor((x + 10) / st.cell) + 1]!
  expect(z(25, 25)).toBe(0); expect(z(0.3, 25)).toBe(0)
  expect(z(-1, 25)).toBeLessThan(-9.99); expect(z(-4, 25)).toBeLessThan(-9.99); expect(z(25, -3.5)).toBeLessThan(-9.99)
})

test('xy profile deeper than the flute: one helix per layer; tabs keep the loops up', () => {
  const m = generate([square], xy('profile-out', 20, { tabs: 2, tabWidth: 4, tabHeight: 3 })).moves
  const plunges = m.filter(q => q.kind === 'plunge' && Math.abs(q.z) < 1e-9 || q.kind === 'plunge' && Math.abs(q.z + 10) < 1e-9)
  expect(plunges.length).toBeGreaterThanOrEqual(2)
  expect(m.some(q => q.kind === 'feed' && Math.abs(q.z + 17) < 1e-9)).toBe(true)  // over the tabs
  expect(m.some(q => q.kind === 'feed' && Math.abs(q.z + 20) < 1e-9)).toBe(true)
})

test('xy pocket: the whole area cleared at full depth, entered only by helices', () => {
  const m = generate([square], xy('pocket', 10)).moves
  expect(m.filter(q => q.kind === 'plunge').every(q => q.z >= -1e-9)).toBe(true)    // never a straight plunge into material
  const st = carved(m), W = st.nx + 2
  for (let cy = 0; cy < st.ny; cy++) for (let cx = 0; cx < st.nx; cx++) {
    const x = (cx + 0.5) * st.cell, y = (cy + 0.5) * st.cell
    const corner = Math.min(Math.hypot(x, y), Math.hypot(50 - x, y), Math.hypot(x, 50 - y), Math.hypot(50 - x, 50 - y)) < 6
    if (!corner && dSq(x, y) > 0.3) expect(st.z[(cy + 1) * W + cx + 1]).toBeLessThan(-9.99)
  }
})

test('flute length and trochoid step from the cutting data', () => {
  expect(fluteLength({ diameter: 6 })).toBe(18)
  expect(fluteLength({ diameter: 1 })).toBe(4)
  expect(fluteLength({ diameter: 6, fluteLen: 22 })).toBe(22)
  expect(fluteLength({ diameter: 3, shape: 'drill' })).toBe(18)
  const flat = { name: 'f', shape: 'flat' as const, diameter: 6, flutes: 2, spindle: 0, feed: 0, plunge: 0 }
  const mdf = cutData(flat, materialById('mdf')).xyStep, alu = cutData(flat, materialById('alu')).xyStep
  expect(alu).toBeGreaterThan(0); expect(alu).toBeLessThan(mdf); expect(mdf).toBeLessThanOrEqual(0.6)
  expect(cutData({ ...flat, shape: 'vbit', angle: 90 }, materialById('mdf')).xyStep).toBe(0)
})
