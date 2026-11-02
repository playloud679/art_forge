import { describe, expect, it } from 'vitest'
import { Carver, carve, makeStock, resetStock, type Stock } from '../src/core/stock'
import { simulate } from '../src/core/sim'
import type { Move } from '../src/core/types'

const mv = (kind: Move['kind'], x: number, y: number, z: number): Move => ({ kind, x, y, z })
/** Height of the cell containing (x, y). */
const zAt = (st: Stock, x: number, y: number) => st.z[(Math.floor(y / st.cell) + 1) * (st.nx + 2) + Math.floor(x / st.cell) + 1]!

describe('stock', () => {
  it('sizes the cells to the cell budget, with a ring at the bottom for the sides', () => {
    const st = makeStock(100, 50, 10, 5000)
    expect(st.cell).toBeCloseTo(1); expect(st.nx).toBe(100); expect(st.ny).toBe(50)
    expect(st.z[0]).toBe(-10); expect(zAt(st, 50, 25)).toBe(0)
  })
  it('a straight cut lowers a band as wide as the tool', () => {
    const st = makeStock(100, 50, 10, 5000)
    carve(st, mv('feed', 10, 25, -2), mv('feed', 90, 25, -2), 3)
    expect(zAt(st, 50, 25)).toBe(-2); expect(zAt(st, 50, 27.6)).toBe(-2)   // cell centre 27.5: within 3 mm
    expect(zAt(st, 50, 28.6)).toBe(0); expect(zAt(st, 95, 25)).toBe(0)
    expect(zAt(st, 92.4, 25)).toBe(-2)                                       // the round end of the cut
  })
  it('a plunge leaves a round hole at its bottom; moves above the surface cut nothing', () => {
    const st = makeStock(100, 50, 10, 5000)
    carve(st, mv('rapid', 20, 20, 5), mv('rapid', 80, 20, 5), 3)
    carve(st, mv('plunge', 50, 25, 5), mv('plunge', 50, 25, -4), 3)
    expect(zAt(st, 50, 25)).toBe(-4); expect(zAt(st, 52.4, 25)).toBe(-4); expect(zAt(st, 54, 25)).toBe(0); expect(zAt(st, 20, 20)).toBe(0)
  })
  it('a ramp is deepest where the tool is lowest, and never goes below the bottom', () => {
    const st = makeStock(100, 50, 10, 5000)
    carve(st, mv('feed', 0, 25, 0), mv('feed', 100, 25, -20), 1)
    expect(zAt(st, 25.2, 25)).toBeCloseTo(-5.2, 0); expect(zAt(st, 99.5, 25)).toBe(-10)
  })
  it('reset gives back the uncut block', () => {
    const st = makeStock(100, 50, 10, 5000)
    carve(st, mv('feed', 10, 25, -2), mv('feed', 90, 25, -2), 3); resetStock(st)
    expect(zAt(st, 50, 25)).toBe(0); expect(st.z[0]).toBe(-10)
  })
})

describe('Carver', () => {
  const path = { moves: [mv('rapid', 10, 25, 5), mv('plunge', 10, 25, -3), mv('feed', 90, 25, -3), mv('rapid', 90, 25, 5)], diameter: 4, feed: 1000, plunge: 100 }
  const sim = simulate([path])
  it('carves up to the tool, in steps or at once alike', () => {
    const a = new Carver(makeStock(100, 50, 10, 5000), sim), b = new Carver(makeStock(100, 50, 10, 5000), sim)
    a.to(sim.total)
    for (let t = 0; t <= sim.total; t += sim.total / 37) b.to(t)
    b.to(sim.total)
    expect(b.st.z).toEqual(a.st.z)
  })
  it('half way along the cut only the first half is carved', () => {
    const c = new Carver(makeStock(100, 50, 10, 5000), sim)
    const at = c.to(sim.ends[0]![1]! + (sim.ends[0]![2]! - sim.ends[0]![1]!) / 2)!
    expect(at.pos.x).toBeCloseTo(50)
    expect(zAt(c.st, 40, 25)).toBe(-3); expect(zAt(c.st, 60, 25)).toBe(0)
  })
  it('going back in time starts over', () => {
    const c = new Carver(makeStock(100, 50, 10, 5000), sim)
    c.to(sim.total); c.to(0)
    expect(zAt(c.st, 50, 25)).toBe(0)
  })
})

describe('ball nose', () => {
  it('leaves a round-bottomed groove', () => {
    const st = makeStock(100, 50, 10, 5000)
    carve(st, mv('feed', 10, 25.5, -3), mv('feed', 90, 25.5, -3), 3, 0, true)
    expect(zAt(st, 50, 25.5)).toBeCloseTo(-3)
    expect(zAt(st, 50, 27.5)).toBeCloseTo(-3 + 3 - Math.sqrt(9 - 4))   // 2 mm aside
    expect(zAt(st, 50, 29.5)).toBe(0)
  })
})
