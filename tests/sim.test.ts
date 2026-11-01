import { describe, expect, it } from 'vitest'
import { RAPID_FEED, simulate, toolAt } from '../src/core/sim'
import type { Move } from '../src/core/types'

const mv = (kind: Move['kind'], x: number, y: number, z: number): Move => ({ kind, x, y, z })
// rapid to (0,0,5), plunge 10 mm at 100 mm/min, cut 100 mm at 1000 mm/min, rapid up 5 mm
const moves = [mv('rapid', 0, 0, 5), mv('plunge', 0, 0, -5), mv('feed', 100, 0, -5), mv('rapid', 100, 0, 5)]
const path = { moves, diameter: 6, feed: 1000, plunge: 100 }

describe('simulate', () => {
  it('times each move at its own rate', () => {
    const s = simulate([path])
    expect(s.ends[0]).toEqual([0, 0.1, 0.2, 0.2 + 10 / RAPID_FEED])
    expect(s.total).toBeCloseTo(0.2 + 10 / RAPID_FEED, 9)
  })
  it('counts the travel between paths in the second one', () => {
    const second = { ...path, moves: [mv('rapid', 100, 50, 5)] }
    const s = simulate([path, second])
    expect(s.ends[1]![0]).toBeCloseTo(s.ends[0]![3]! + 50 / RAPID_FEED, 9)
  })
  it('adds no time for a zero feed', () => {
    expect(simulate([{ ...path, feed: 0, plunge: 0 }]).total).toBeCloseTo(10 / RAPID_FEED, 9)
  })
})

describe('toolAt', () => {
  const s = simulate([path])
  it('interpolates along the current move', () => {
    const t = toolAt(s, 0.15)!
    expect(t.i).toBe(2); expect(t.pos.x).toBeCloseTo(50); expect(t.pos.z).toBe(-5)
  })
  it('clamps before the start and after the end', () => {
    expect(toolAt(s, -1)!.pos).toEqual(moves[0])
    expect(toolAt(s, 99)!.pos).toEqual(moves[3])
  })
  it('moves on to the next path and skips empty ones', () => {
    const s2 = simulate([path, { ...path, moves: [] }, { ...path, moves: [mv('rapid', 0, 0, 5), mv('plunge', 0, 0, -1)] }])
    const t = toolAt(s2, s2.total)!
    expect(t.k).toBe(2); expect(t.pos.z).toBe(-1)
  })
  it('is null without moves', () => {
    expect(toolAt(simulate([]), 0)).toBeNull()
  })
})
