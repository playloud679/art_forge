import { expect, test } from 'vitest'
import { chamfer, arcFitted, arcSwept, circle, createBorder, ellipse, fillet, nextPoint, offsetVectors, polygon, rectangle, star, toCircles, toRectangles } from '../src/core/create'
import { bboxOf, mk } from '../src/core/ops'

const area = (p: { x: number; y: number }[]) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a.x * b.y - b.x * a.y }, 0) / 2)

test('plain and rounded rectangle', () => {
  expect(bboxOf([rectangle({ x: 0, y: 0, w: 40, h: 20 })])).toEqual({ x0: 0, y0: 0, x1: 40, y1: 20 })
  const r = rectangle({ x: 0, y: 0, w: 40, h: 20, radius: 5 })
  expect(r.pts.length).toBeGreaterThan(8)
  expect(area(r.pts)).toBeCloseTo(800 - (4 - Math.PI) * 25, 0)
})
test('inverted corners remove area outward of a plain rectangle', () => {
  const r = rectangle({ x: 0, y: 0, w: 40, h: 20, radius: 5, invert: true })
  expect(area(r.pts)).toBeCloseTo(800 - (Math.PI / 4) * 25 * 4, 0)
  const b = bboxOf([r])!
  expect(b.x0).toBeCloseTo(0); expect(b.y0).toBeCloseTo(0); expect(b.x1).toBeCloseTo(40); expect(b.y1).toBeCloseTo(20)
})
test('rectangle rotates about its start corner', () => {
  const b = bboxOf([rectangle({ x: 0, y: 0, w: 10, h: 10, angle: 90 })])!
  expect(b.x0).toBeCloseTo(-10); expect(b.x1).toBeCloseTo(0)
})
test('circle area and tolerance', () => expect(area(circle({ x: 0, y: 0 }, 25).pts)).toBeCloseTo(Math.PI * 625, -1))
test('ellipse bbox', () => { const b = bboxOf([ellipse({ x: 10, y: 10 }, 40, 20)])!; expect(b.x1 - b.x0).toBeCloseTo(40, 1); expect(b.y1 - b.y0).toBeCloseTo(20, 1) })
test('polygon has n corners with the first at top', () => { const p = polygon({ x: 0, y: 0 }, 10, 5); expect(p.pts).toHaveLength(5); expect(p.pts[0]!.y).toBeCloseTo(10) })
test('star has 2n vertices alternating radii', () => {
  const s = star({ x: 0, y: 0 }, 10, 4, 5)
  expect(s.pts).toHaveLength(10); expect(Math.hypot(s.pts[1]!.x, s.pts[1]!.y)).toBeCloseTo(4)
})
test('swept arc quarter circle, ccw and cw', () => {
  const a = arcSwept({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 5 }, false)!
  expect(a.sweepDeg).toBeCloseTo(90); expect(a.radius).toBeCloseTo(10)
  const last = a.shape.pts[a.shape.pts.length - 1]!; expect(last.x).toBeCloseTo(0); expect(last.y).toBeCloseTo(10)
  expect(arcSwept({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 5 }, true)!.sweepDeg).toBeCloseTo(-270)
})
test('fitted arc passes through the mid point', () => {
  const a = arcFitted({ x: 10, y: 0 }, { x: -10, y: 0 }, { x: 0, y: 10 })!
  expect(a.radius).toBeCloseTo(10); expect(a.sweepDeg).toBeCloseTo(180)
  expect(Math.max(...a.shape.pts.map(p => p.y))).toBeCloseTo(10, 1)
  expect(arcFitted({ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 })).toBeNull()
})
test('next point modes', () => {
  expect(nextPoint({ x: 1, y: 1 }, 'delta', 2, 3)).toEqual({ x: 3, y: 4 })
  const p = nextPoint({ x: 0, y: 0 }, 'polar', 90, 5); expect(p.x).toBeCloseTo(0); expect(p.y).toBeCloseTo(5)
})
test('fillet replaces four square corners and shrinks the area', () => {
  const sq = mk([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }], true)
  const { shape, skipped } = fillet(sq, 4)
  expect(skipped).toBe(0); expect(area(shape.pts)).toBeCloseTo(400 - (4 - Math.PI) * 16, 0)
})
test('fillet skips corners when the radius is too large and can target one node', () => {
  const sq = mk([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }], true)
  expect(fillet(sq, 15).skipped).toBe(4)
  const one = fillet(sq, 4, [2]); expect(one.shape.pts.length).toBeGreaterThan(5); expect(one.shape.pts[0]).toEqual({ x: 0, y: 0 })
})
test('offset in / out / both and corner types', () => {
  const sq = mk([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }], true)
  expect(bboxOf(offsetVectors([sq], 3, 'out', 'sharp'))!.x0).toBeCloseTo(-3, 1)
  expect(bboxOf(offsetVectors([sq], 3, 'in', 'round'))!.x0).toBeCloseTo(3, 1)
  expect(offsetVectors([sq], 3, 'both', 'chamfer')).toHaveLength(2)
  const sharp = area(offsetVectors([sq], 3, 'out', 'sharp')[0]!.pts), round = area(offsetVectors([sq], 3, 'out', 'round')[0]!.pts)
  expect(sharp).toBeGreaterThan(round)
  expect(offsetVectors([sq], 30, 'in', 'round')).toHaveLength(0)
})
test('offset on a clockwise polygon still grows outward', () => {
  const cw = mk([{ x: 0, y: 0 }, { x: 0, y: 20 }, { x: 20, y: 20 }, { x: 20, y: 0 }], true)
  expect(bboxOf(offsetVectors([cw], 3, 'out', 'round'))!.x0).toBeCloseTo(-3, 1)
})
test('border and shape conversion', () => {
  const sq = mk([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }, { x: 0, y: 10 }], true)
  expect(bboxOf([createBorder([sq], 2, 3)!])).toEqual({ x0: -2, y0: -3, x1: 22, y1: 13 })
  const c = bboxOf(toCircles([sq]))!; expect(c.x1 - c.x0).toBeCloseTo(20, 1)
  const r = bboxOf(toRectangles([sq], 6, 4))!; expect(r).toEqual({ x0: 7, y0: 3, x1: 13, y1: 7 })
})

test('chamfer cuts every square corner and removes the corner triangles', () => {
  const sq = mk([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }], true)
  const { shape, skipped } = chamfer(sq, 4)
  expect(skipped).toBe(0); expect(shape.pts).toHaveLength(8); expect(area(shape.pts)).toBeCloseTo(400 - 4 * 8, 6)   // 4 triangles of 4·4/2
})
test('chamfer with two distances is asymmetric and respects the edge direction', () => {
  const sq = mk([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }], true)
  const { shape } = chamfer(sq, 6, 2, [1])          // corner at (20,0): 6 back along the bottom edge, 2 up the right edge
  expect(shape.pts).toHaveLength(5)
  expect(shape.pts[1]).toEqual({ x: 14, y: 0 }); expect(shape.pts[2]).toEqual({ x: 20, y: 2 })
})
test('chamfer skips corners that do not fit and works on open polylines', () => {
  const sq = mk([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }], true)
  expect(chamfer(sq, 15).skipped).toBe(4)
  const open = mk([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], false)
  const r = chamfer(open, 3)
  expect(r.shape.pts).toHaveLength(4); expect(r.shape.pts[0]).toEqual({ x: 0, y: 0 }); expect(r.shape.pts[3]).toEqual({ x: 10, y: 10 })   // end points untouched
})
