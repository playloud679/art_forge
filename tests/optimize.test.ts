import { expect, test } from 'vitest'
import { circle } from '../src/core/create'
import { rectShape } from '../src/core/ops'
import { generate } from '../src/core/toolpath'
import { makeToolpath, pathLengths, sortOps } from '../src/core/toolpaths'
import type { Move, OpParams, Shape } from '../src/core/types'

const P = (kind: OpParams['kind'], d = 6, name = ''): OpParams => ({ kind, tool: { name, diameter: d, spindle: 12000, feed: 1000, plunge: 300 }, depth: 6, passDepth: 3, safeZ: 5, stepover: 0.4 })
const sq = (x: number, y: number, s = 20) => rectShape({ x, y }, { x: x + s, y: y + s })
/** Where each plunge after a rapid happens (from safe Z, or from just above the previous pass): one entry per contour pass. */
const entries = (m: Move[]) => m.filter((v, i) => v.kind === 'plunge' && m[i - 1]?.kind === 'rapid')

test('drilling visits the holes nearest first, from the origin', () => {
  const holes = [100, 10, 50].map(x => circle({ x, y: 10 }, 2))
  const xs = entries(generate(holes, P('drill')).moves).map(v => Math.round(v.x))
  expect([...new Set(xs)]).toEqual([10, 50, 100])
})

test('profiles finish one contour (all passes) before the next, nearest first', () => {
  const m = generate([sq(200, 0), sq(0, 0)], P('profile-out')).moves
  const xs = entries(m).map(v => (v.x < 100 ? 'near' : 'far'))
  expect(xs).toEqual(['near', 'near', 'far', 'far'])
})

test('a hole is cut before the outline around it, even when the outline is nearer', () => {
  const frame = rectShape({ x: 0, y: 0 }, { x: 100, y: 100 }), hole = rectShape({ x: 40, y: 40 }, { x: 60, y: 60 })
  const m = generate([frame, hole], P('profile-out')).moves
  const inHole = (v: Move) => v.x > 30 && v.x < 70 && v.y > 30 && v.y < 70
  expect(entries(m).map(inHole)).toEqual([true, true, false, false])
})

test('pockets work one piece at a time and start each ring near the tool', () => {
  const ss: Shape[] = [sq(200, 0), sq(0, 0)]
  const m = generate(ss, P('pocket')).moves
  const far = entries(m).map(v => v.x > 100)
  expect(far.indexOf(true)).toBeGreaterThan(0)
  expect(far.slice(far.indexOf(true)).every(Boolean)).toBe(true)      // once on the far piece it never comes back
  expect(pathLengths(m).rapid).toBeLessThan(800)
})

test('pathLengths splits cutting and rapid travel', () => {
  const m: Move[] = [{ kind: 'rapid', x: 0, y: 0, z: 5 }, { kind: 'plunge', x: 0, y: 0, z: -1 }, { kind: 'feed', x: 10, y: 0, z: -1 }, { kind: 'rapid', x: 10, y: 0, z: 5 }]
  expect(pathLengths(m)).toEqual({ cut: 16, rapid: 6 })
})

test('sortOps: holes, areas, inside contours, outlines last; grouped by tool, keeping the tool in the spindle', () => {
  const s = [sq(0, 0)]
  const out = makeToolpath(s, P('profile-out', 6, 'A')), drill = makeToolpath(s, P('drill', 3, 'B'))
  const pocketA = makeToolpath(s, P('pocket', 6, 'A')), pocketB = makeToolpath(s, P('pocket', 3, 'B')), inner = makeToolpath(s, P('profile-in', 6, 'A'))
  const sorted = sortOps([out, pocketA, inner, drill, pocketB])
  expect(sorted).toEqual([drill, pocketB, pocketA, inner, out])
})
