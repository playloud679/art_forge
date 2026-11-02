import { describe, expect, it } from 'vitest'
import { rectShape } from '../src/core/ops'
import { components, generate } from '../src/core/toolpath'
import { carve, makeStock, type Stock } from '../src/core/stock'
import { Doc } from '../src/core/doc'
import { parseProject } from '../src/core/file'
import { makeToolpath } from '../src/core/toolpaths'
import type { Move, OpParams } from '../src/core/types'

// a 10 mm wide, 40 mm long stroke; 60° V bit (half angle 30°)
const stroke = rectShape({ x: 0, y: 0 }, { x: 40, y: 10 })
const P = (extra: Partial<OpParams> = {}): OpParams => ({ kind: 'vcarve', tool: { name: '', diameter: 12, spindle: 18000, feed: 1500, plunge: 500 }, depth: 20, passDepth: 1, safeZ: 5, stepover: 0.4, vAngle: 60, vStep: 0.1, ...extra })
const tan30 = Math.tan(Math.PI / 6)
const levels = (m: Move[]) => [...new Set(m.filter(q => q.kind === 'feed').map(q => +q.z.toFixed(6)))].sort((a, b) => b - a)

describe('V-carve toolpath', () => {
  it('each inward contour at distance d is cut at depth d / tan(half angle)', () => {
    const z = levels(generate([stroke], P()).moves)
    expect(z[0]).toBeCloseTo(-0.1 / tan30, 5)
    expect(z[1]).toBeCloseTo(-0.2 / tan30, 5)
    // the deepest contour is just short of the centre line, 5 mm from the edges
    expect(z[z.length - 1]!).toBeLessThan(-4.8 / tan30); expect(z[z.length - 1]!).toBeGreaterThan(-5 / tan30)
  })
  it('the maximum depth gives a flat bottom: deeper contours stay at it', () => {
    const m = generate([stroke], P({ depth: 3 })).moves, z = levels(m)
    expect(Math.min(...z)).toBe(-3)
    expect(m.filter(q => q.kind === 'feed' && q.z === -3).length).toBeGreaterThanOrEqual(8)   // at least two flat contours (4 sides each)
  })
  it('contours are linked by a short feed one step inward; sideways rapids only at safe Z', () => {
    const m = generate([stroke], P({ vStep: 0.5 })).moves
    for (let i = 1; i < m.length; i++) {
      const a = m[i - 1]!, b = m[i]!
      if (b.kind === 'feed' && b.z !== a.z) expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThanOrEqual(1 + 1e-9)   // the link: ≤ 2 steps
      if (b.kind === 'rapid' && (a.x !== b.x || a.y !== b.y)) expect(a.z).toBe(5)
    }
    expect(m.filter(q => q.kind === 'rapid').length).toBeLessThanOrEqual(3)   // one way in, one way out for the whole stroke
  })
  it('the bit angle and step survive save/open', () => {
    const d = new Doc(); d.addToolpath(makeToolpath([stroke], P({ vAngle: 90, vStep: 0.2 })))
    expect(parseProject(d.toFileText()).toolpaths[0]!.params).toMatchObject({ kind: 'vcarve', vAngle: 90, vStep: 0.2 })
  })
})

describe('carving with a V bit', () => {
  const zAt = (st: Stock, x: number, y: number) => st.z[(Math.floor(y / st.cell) + 1) * (st.nx + 2) + Math.floor(x / st.cell) + 1]!
  it('leaves a V groove: deepest on the path, rising by 1 / tan(half angle) per mm aside', () => {
    const st = makeStock(100, 50, 10, 5000)            // 1 mm cells, centres at .5
    carve(st, { kind: 'feed', x: 10, y: 25.5, z: -2 }, { kind: 'feed', x: 90, y: 25.5, z: -2 }, 6, tan30)
    expect(zAt(st, 50, 25.5)).toBeCloseTo(-2)
    expect(zAt(st, 50, 26.5)).toBeCloseTo(-2 + 1 / tan30)
    expect(zAt(st, 50, 28.5)).toBe(0)                  // the cone is above the surface there
  })
  it('a plunge leaves a cone', () => {
    const st = makeStock(100, 50, 10, 5000)
    carve(st, { kind: 'rapid', x: 50.5, y: 25.5, z: 5 }, { kind: 'plunge', x: 50.5, y: 25.5, z: -3 }, 6, tan30)
    expect(zAt(st, 50.5, 25.5)).toBeCloseTo(-3); expect(zAt(st, 51.5, 25.5)).toBeCloseTo(-3 + 1 / tan30)
  })
})

describe('components', () => {
  it('splits an area into its pieces, each outer with its own holes', () => {
    const sq = (x: number, y: number, s: number) => [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }]
    const hole = (x: number, y: number, s: number) => sq(x, y, s).reverse()
    const g = components([sq(0, 0, 10), hole(2, 2, 3), sq(20, 0, 10), hole(22, 2, 3), hole(26, 6, 2)])
    expect(g.map(c => c.length)).toEqual([2, 3])
  })
})
