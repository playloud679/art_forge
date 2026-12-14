import { expect, test } from 'vitest'
import { rectShape } from '../src/core/ops'
import { generate, tabIntervals } from '../src/core/toolpath'
import type { Move, OpParams } from '../src/core/types'

// 100 × 50 rectangle cut on the line (profile-on), Ø6, 6 mm deep in two 3 mm passes
const sq = rectShape({ x: 0, y: 0 }, { x: 100, y: 50 })
const P = (extra: Partial<OpParams> = {}): OpParams => ({ kind: 'profile-on', tool: { name: '', diameter: 6, spindle: 12000, feed: 1000, plunge: 300 }, depth: 6, passDepth: 3, safeZ: 5, stepover: 0.4, ...extra })
const cuts = (m: Move[]) => m.filter(q => q.kind !== 'rapid')
const minZ = (m: Move[]) => Math.min(...m.map(q => q.z))

test('tabIntervals: evenly spaced, width + diameter long, none when they do not fit', () => {
  expect(tabIntervals(300, 4, 10, 6)).toEqual([[29.5, 45.5], [104.5, 120.5], [179.5, 195.5], [254.5, 270.5]])
  expect(tabIntervals(300, 0, 10, 6)).toEqual([])
  expect(tabIntervals(30, 2, 10, 6)).toEqual([])                         // 2 × 16 mm do not fit in 30 mm
})

test('without ramp and tabs: plunge, one feed per corner back to the start, then straight up', () => {
  const m = generate([sq], P()).moves
  expect(m.slice(0, 7).map(q => q.kind)).toEqual(['rapid', 'plunge', 'feed', 'feed', 'feed', 'feed', 'rapid'])
  expect(m[6]).toMatchObject({ x: m[5]!.x, y: m[5]!.y, z: 5 })
})

test('every rapid that moves sideways happens at safe Z', () => {
  for (const extra of [{}, { ramp: 20 }, { tabs: 2, tabWidth: 8, tabHeight: 2 }]) for (const kind of ['profile-out', 'pocket'] as const) {
    const m = generate([sq], { ...P(extra), kind }).moves
    for (let i = 1; i < m.length; i++) {
      const a = m[i - 1]!, b = m[i]!
      if (b.kind === 'rapid' && (a.x !== b.x || a.y !== b.y)) { expect(a.z).toBe(5); expect(b.z).toBe(5) }
    }
  }
})

test('tabs: the deep pass lifts to the tab top over width + diameter, the shallow pass is untouched', () => {
  const m = generate([sq], P({ tabs: 2, tabWidth: 8, tabHeight: 2 })).moves
  const deep = cuts(m).filter(q => q.z < -3.5 || Math.abs(q.z + 4) < 1e-9)
  const lifted = deep.filter(q => Math.abs(q.z + 4) < 1e-9)              // tab top = -6 + 2
  expect(lifted.length).toBe(4)                                          // two tabs: lift + drop points, each at the tab level
  expect(minZ(m)).toBeCloseTo(-6)
  // the first pass (-3) never goes up to the tab level
  const firstLap = cuts(m).slice(0, 6)
  expect(firstLap.every(q => Math.abs(q.z + 3) < 1e-9)).toBe(true)
  // each tab spans 14 mm along the contour (8 + Ø6)
  const ends = deep.filter((q, i, a) => i > 0 && Math.abs(q.z + 4) < 1e-9 && Math.abs(a[i - 1]!.z + 4) < 1e-9)
  for (const e of ends) { const s = deep[deep.indexOf(e) - 1]!; expect(Math.hypot(e.x - s.x, e.y - s.y)).toBeCloseTo(14) }
})

test('tabs taller than the depth are ignored', () => {
  expect(generate([sq], P({ tabs: 2, tabWidth: 8, tabHeight: 6 })).moves).toEqual(generate([sq], P()).moves)
})

test('ramp: each pass descends along the contour from the previous level, then a full lap at depth', () => {
  const m = generate([sq], P({ ramp: 20 })).moves
  const plunges = m.filter(q => q.kind === 'plunge')
  expect(plunges.map(q => q.z)).toEqual([0, -3])                          // straight down only to the surface / previous pass
  // after the first plunge the tool reaches -3 exactly 20 mm along the bottom edge
  const i = m.indexOf(plunges[0]!), r = m[i + 1]!
  expect(r).toEqual({ kind: 'feed', x: 20, y: 0, z: -3 })
  // the full lap ends back at the ramp end, so the ramped stretch is re-cut at depth
  const lap = m.slice(i + 1, m.indexOf(plunges[1]!) - 3)                  // up to the retract, the rapid to the start and the rapid down
  expect(lap[lap.length - 1]).toEqual({ kind: 'feed', x: 20, y: 0, z: -3 })
  expect(minZ(m)).toBeCloseTo(-6)
})

test('ramp longer than the contour is limited to one lap', () => {
  const m = generate([rectShape({ x: 0, y: 0 }, { x: 10, y: 10 })], P({ ramp: 500, depth: 3 })).moves
  const reach = m.findIndex(q => q.kind === 'feed' && Math.abs(q.z + 3) < 1e-9)
  expect(m[reach]).toMatchObject({ x: 0, y: 0 })                          // depth reached after exactly one lap (40 mm)
})

test('ramp in a pocket: no plunge below the previous level', () => {
  const m = generate([sq], { ...P({ ramp: 15 }), kind: 'pocket' }).moves
  const plungeZ = new Set(m.filter(q => q.kind === 'plunge').map(q => q.z))
  expect([...plungeZ].sort()).toEqual([-3, 0])                             // to the surface, then to the first pass: never to -6
  expect(minZ(m)).toBeCloseTo(-6)
})
