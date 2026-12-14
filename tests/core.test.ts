import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { generate, depthLevels } from '../src/core/toolpath'
import { isPost, parseCon, runPost } from '../src/core/post'
import type { OpParams, Shape } from '../src/core/types'

const tool = { name: 'EM6', diameter: 6, spindle: 12000, feed: 1000, plunge: 300 }
const square: Shape = { id: 1, closed: true, pts: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 50 }] }
const params = (kind: OpParams['kind']): OpParams => ({ kind, tool, depth: 6, passDepth: 3, safeZ: 5, stepover: 0.4 })

test('depth levels split evenly', () => expect(depthLevels(6, 4)).toEqual([-3, -6]))

test('outside profile grows the contour by tool radius', () => {
  const tp = generate([square], params('profile-out'))
  const xs = tp.moves.filter(m => m.kind === 'feed').map(m => m.x)
  expect(Math.min(...xs)).toBeCloseTo(-3, 1)
  expect(Math.max(...xs)).toBeCloseTo(53, 1)
})

test('pocket produces several rings per level', () => {
  const tp = generate([square], params('pocket'))
  expect(tp.moves.filter(m => m.kind === 'plunge').length).toBeGreaterThan(4)
})

test('Mach3 post-processor emits numbered G-code', () => {
  const cfg = parseCon(readFileSync('src/postp/mach3_mm.con', 'utf8'))
  const nc = runPost(cfg, [generate([square], params('profile-on'))], { fileName: 't', xSize: 50, ySize: 50, zMaterial: 6, safeZ: 5 })
  console.log(nc.split(/\r?\n/).slice(0, 25).join('\n'))
  expect(nc).toContain('G1')
  expect(nc).toContain('M30')
})

import { readdirSync } from 'node:fs'
test('all bundled post-processors generate non-empty output', () => {
  const files = readdirSync('src/postp').filter(f => /\.con$/i.test(f))
  const tp = generate([square], params('profile-out'))
  const bad: string[] = []
  for (const f of files) {
    const cfg = parseCon(readFileSync('src/postp/' + f, 'latin1'))
    const nc = runPost(cfg, [tp], { fileName: 't', xSize: 50, ySize: 50, zMaterial: 6, safeZ: 5 })
    if (nc.trim().length < 20) bad.push(f)
  }
  console.log(files.length, 'posts, empty:', bad)
  expect(bad).toEqual([])
})

import { regionOf } from '../src/core/toolpath'
import { rectShape } from '../src/core/ops'

const box = (x0: number, y0: number, x1: number, y1: number) => rectShape({ x: x0, y: y0 }, { x: x1, y: y1 })
const feedX = (tp: ReturnType<typeof generate>) => tp.moves.filter(m => m.kind !== 'rapid').map(m => m.x)
const PP = (kind: OpParams['kind'], multi?: OpParams['multi']): OpParams => ({ ...params(kind), multi })

test('pocket of nested figures machines the area between them by default', () => {
  const outer = box(0, 0, 60, 60), inner = box(20, 20, 40, 40)
  const tp = generate([outer, inner], params('pocket'))
  const feed = tp.moves.filter(m => m.kind !== 'rapid')
  expect(Math.min(...feed.map(m => m.x))).toBeCloseTo(3, 1)                       // reaches the outer wall (minus the tool radius)
  expect(feed.some(m => m.x > 43 && m.x < 57)).toBe(true)                         // and the band around the island
  // the tool centre always stays at least one tool radius (3 mm, less polygon approximation) away from the inner figure
  const dist = (m: { x: number; y: number }) => Math.hypot(Math.max(20 - m.x, 0, m.x - 40), Math.max(20 - m.y, 0, m.y - 40))
  expect(Math.min(...feed.map(dist))).toBeGreaterThan(2.9)
})
test('pocket intersection is still available explicitly', () => {
  const xs = feedX(generate([box(0, 0, 50, 50), box(30, 0, 80, 50)], PP('pocket', 'intersect')))
  expect(Math.min(...xs)).toBeCloseTo(33, 1); expect(Math.max(...xs)).toBeCloseTo(47, 1)
  expect(generate([box(0, 0, 10, 10), box(40, 0, 50, 10)], PP('pocket', 'intersect')).moves).toHaveLength(0)
  const nested = feedX(generate([box(0, 0, 60, 60), box(20, 20, 40, 40)], PP('pocket', 'intersect')))
  expect(Math.min(...nested)).toBeGreaterThan(20)
})
test('pocket union and separate modes', () => {
  const a = box(0, 0, 50, 50), b = box(30, 0, 80, 50)
  const u = feedX(generate([a, b], PP('pocket', 'union')))
  expect(Math.min(...u)).toBeCloseTo(3, 1); expect(Math.max(...u)).toBeCloseTo(77, 1)
  expect(generate([a, b], PP('pocket', 'separate')).moves.length).toBeGreaterThan(generate([a, b], PP('pocket', 'union')).moves.length)
})
test('pocket of two separate figures machines both', () => {
  const xs = feedX(generate([box(0, 0, 20, 20), box(100, 0, 120, 20)], params('pocket')))
  expect(Math.min(...xs)).toBeCloseTo(3, 1); expect(Math.max(...xs)).toBeCloseTo(117, 1)
})
test('profile of nested figures follows the outer wall from outside and the inner one from inside', () => {
  const tp = generate([box(0, 0, 60, 60), box(20, 20, 40, 40)], params('profile-out'))
  const feed = tp.moves.filter(m => m.kind !== 'rapid')
  expect(Math.min(...feed.map(m => m.x))).toBeCloseTo(-3, 1)                      // around the outside of the outer figure
  expect(feed.some(m => Math.abs(m.x - 23) < 0.2) && feed.some(m => Math.abs(m.x - 37) < 0.2)).toBe(true)   // inner ring at 23..37: tool inside the hole
  expect(feed.some(m => Math.abs(m.x - 17) < 0.2)).toBe(false)                    // not around the outside of the inner figure
})
test('profile of two unrelated figures follows each one separately', () => {
  const tp = generate([box(0, 0, 20, 20), box(100, 0, 120, 20)], params('profile-out'))
  const xs = feedX(tp)
  expect(Math.min(...xs)).toBeCloseTo(-3, 1); expect(Math.max(...xs)).toBeCloseTo(123, 1)
  expect(tp.moves.filter(m => m.kind === 'plunge').length).toBe(4)   // 2 figures × 2 depth passes
  const overlap = generate([box(0, 0, 50, 50), box(30, 0, 80, 50)], params('profile-out'))
  expect(overlap.moves.filter(m => m.kind === 'plunge').length).toBe(4)   // overlapping but not nested: still one ring each
})
test('regionOf combines polygons', () => {
  const p = (s: ReturnType<typeof box>) => s.pts
  expect(regionOf([p(box(0, 0, 50, 50)), p(box(30, 0, 80, 50))], 'intersect')).toHaveLength(1)
  expect(regionOf([p(box(0, 0, 10, 10)), p(box(40, 0, 50, 10))], 'intersect')).toHaveLength(0)
  expect(regionOf([p(box(0, 0, 60, 60)), p(box(20, 20, 40, 40))], 'evenodd')).toHaveLength(2)   // outer ring + hole
})

test('bundled posts: plunges at the plunge rate, ASCII tool comments; isPost rejects other text', () => {
  const tp = generate([square], params('profile-out'))
  tp.tool = { ...tp.tool, name: 'Flat Ø6 (2F)', feed: 1200, plunge: 300 }
  const nc = runPost(parseCon(readFileSync('src/postp/gcode_mm.con', 'utf8')), [tp], { fileName: 't', xSize: 50, ySize: 50, zMaterial: 6, safeZ: 5 })
  expect(nc).toMatch(/G1[^\n]*Z-[\d.]+F300/)
  expect(nc).toContain('F1200')
  const m3 = runPost(parseCon(readFileSync('src/postp/mach3_mm.con', 'utf8')), [tp], { fileName: 't', xSize: 50, ySize: 50, zMaterial: 6, safeZ: 5 })
  expect(m3).toContain('(Flat D6 2F D6)')
  expect(isPost(parseCon(readFileSync('src/postp/hpgl.con', 'utf8')))).toBe(true)
  expect(isPost(parseCon('hello\nDESCRIPTION = "x"'))).toBe(false)
})
