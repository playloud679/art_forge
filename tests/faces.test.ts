import { expect, test } from 'vitest'
import { computeFaces, defaultAreas, inFace } from '../src/core/faces'
import { generate } from '../src/core/toolpath'
import { rectShape } from '../src/core/ops'
import type { OpParams } from '../src/core/types'

const box = (a: number, b: number, c: number, d: number) => rectShape({ x: a, y: b }, { x: c, y: d }).pts
const tri = (cx: number, cy: number, r: number, up: boolean) => Array.from({ length: 3 }, (_, i) => { const a = (up ? Math.PI / 2 : -Math.PI / 2) + (i * 2 * Math.PI) / 3; return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) } })

test('two overlapping squares give three areas, sorted left to right', () => {
  const f = computeFaces([box(0, 0, 50, 50), box(30, 0, 80, 50)])
  expect(f).toHaveLength(3)
  expect(f.map(x => x.cover.length)).toEqual([1, 2, 1])
  expect(defaultAreas(f)).toEqual([0, 2])                       // even-odd: the overlap is excluded
})
test('nested figures give a ring and the inner area', () => {
  const f = computeFaces([box(0, 0, 60, 60), box(20, 20, 40, 40)])
  expect(f).toHaveLength(2)
  const ring = f.find(x => x.cover.length === 1)!, inner = f.find(x => x.cover.length === 2)!
  expect(ring.paths).toHaveLength(2)                             // outer contour + the hole
  expect(inFace({ x: 10, y: 30 }, ring)).toBe(true); expect(inFace({ x: 30, y: 30 }, ring)).toBe(false); expect(inFace({ x: 30, y: 30 }, inner)).toBe(true)
})
test('a six-pointed star made of two triangles has seven areas', () => {
  expect(computeFaces([tri(0, 0, 30, true), tri(0, 0, 30, false)])).toHaveLength(7)   // 6 tips + the central hexagon
})
test('disjoint figures stay separate areas; slivers are dropped', () => {
  expect(computeFaces([box(0, 0, 10, 10), box(40, 0, 50, 10)])).toHaveLength(2)
  expect(computeFaces([box(0, 0, 10, 10)])).toHaveLength(1)
})

const P = (areas?: number[]): OpParams => ({ kind: 'pocket', tool: { name: '', diameter: 6, spindle: 1, feed: 1, plunge: 1 }, depth: 3, passDepth: 3, safeZ: 5, stepover: 0.4, multi: 'areas', areas })
const xs = (tp: ReturnType<typeof generate>) => tp.moves.filter(m => m.kind !== 'rapid').map(m => m.x)
const shapes = [rectShape({ x: 0, y: 0 }, { x: 50, y: 50 }), rectShape({ x: 30, y: 0 }, { x: 80, y: 50 })]

test('pocket machines only the chosen areas', () => {
  const mid = xs(generate(shapes, P([1])))                       // only the overlap
  expect(Math.min(...mid)).toBeCloseTo(33, 1); expect(Math.max(...mid)).toBeCloseTo(47, 1)
  const sides = xs(generate(shapes, P([0, 2])))                  // both outer parts, never the middle
  expect(Math.min(...sides)).toBeCloseTo(3, 1); expect(Math.max(...sides)).toBeCloseTo(77, 1)
  expect(sides.every(x => x < 27.1 || x > 52.9)).toBe(true)
  expect(generate(shapes, P([])).moves).toHaveLength(0)           // nothing chosen, nothing machined
})
test('neighbouring chosen areas are merged: no wall is left between them', () => {
  const all = xs(generate(shapes, P([0, 1, 2])))
  expect(Math.min(...all)).toBeCloseTo(3, 1); expect(Math.max(...all)).toBeCloseTo(77, 1)
  // choosing every area is the same region as the union of the figures, so the same toolpath
  const union = generate(shapes, { ...P(), multi: 'union' })
  expect(generate(shapes, P([0, 1, 2])).moves).toEqual(union.moves)
})
test('without an explicit choice the even-odd areas are used', () => {
  const d = xs(generate(shapes, P(undefined)))
  expect(d.every(x => x < 27.1 || x > 52.9)).toBe(true)
})
