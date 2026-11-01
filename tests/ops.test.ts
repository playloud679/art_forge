import { expect, test } from 'vitest'
import { align, bboxOf, booleanOp, distribute, join, mk, move, polarArray, rectShape, rotate, scale, offsetShape } from '../src/core/ops'
import { Doc } from '../src/core/doc'

const r = (x: number, y: number, w: number, h: number) => rectShape({ x, y }, { x: x + w, y: y + h })

test('align left/hcenter/top against a reference box', () => {
  const a = r(10, 0, 10, 10), b = r(40, 5, 20, 10)
  const ref = bboxOf([a, b])!
  expect(bboxOf(align([a, b], 'left', ref))!.x0).toBe(10)
  const c = align([a, b], 'hcenter', ref)
  expect(bboxOf([c[0]!])!.x0 + 5).toBeCloseTo(bboxOf([c[1]!])!.x0 + 10)
  expect(bboxOf(align([a, b], 'top', ref))!.y1).toBe(15)
})

test('distribute equalises gaps', () => {
  const s = [r(0, 0, 10, 10), r(15, 0, 20, 10), r(100, 0, 10, 10)]
  const out = distribute(s, 'h', 'gaps').map(x => bboxOf([x])!)
  expect(out[1]!.x0 - out[0]!.x1).toBeCloseTo(out[2]!.x0 - out[1]!.x1)
})

test('distribute centres keeps ends and spaces middle evenly', () => {
  const s = [r(0, 0, 10, 10), r(12, 0, 4, 10), r(100, 0, 10, 10)]
  const out = distribute(s, 'h', 'centers').map(x => bboxOf([x])!)
  const cx = out.map(b => (b.x0 + b.x1) / 2)
  expect(cx[1]! - cx[0]!).toBeCloseTo(cx[2]! - cx[1]!)
})

test('boolean subtract removes the clip area', () => {
  const out = booleanOp([r(0, 0, 10, 10), r(5, 0, 10, 10)], 'subtract')
  const b = bboxOf(out)!
  expect(b.x0).toBeCloseTo(0); expect(b.x1).toBeCloseTo(5)
})
test('boolean union merges overlapping boxes', () => {
  const out = booleanOp([r(0, 0, 10, 10), r(5, 0, 10, 10)], 'union')
  expect(out).toHaveLength(1); expect(bboxOf(out)!.x1).toBeCloseTo(15)
})

test('join chains open polylines into a closed shape', () => {
  const o = (a: [number, number], b: [number, number]) => mk([{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }], false)
  const out = join([o([0, 0], [10, 0]), o([10, 10], [10, 0]), o([10, 10], [0, 0])])
  expect(out).toHaveLength(1); expect(out[0]!.closed).toBe(true); expect(out[0]!.pts).toHaveLength(3)
})

test('rotate 90 degrees about origin', () => {
  const s = rotate([r(0, 0, 10, 0)], { x: 0, y: 0 }, Math.PI / 2)
  expect(bboxOf(s)!.y1).toBeCloseTo(10)
})
test('scale and move compose', () => {
  const s = move(scale([r(0, 0, 10, 10)], { x: 0, y: 0 }, 2, 3), 1, 1)
  expect(bboxOf(s)).toEqual({ x0: 1, y0: 1, x1: 21, y1: 31 })
})
test('polar array makes n-1 copies', () => expect(polarArray([r(10, 0, 2, 2)], { x: 0, y: 0 }, 6, 360)).toHaveLength(5))
test('offset grows a square', () => expect(bboxOf(offsetShape(r(0, 0, 10, 10), 2))!.x0).toBeCloseTo(-2, 1))

test('undo/redo restores shapes and selection', () => {
  const d = new Doc(); const s = r(0, 0, 5, 5)
  d.checkpoint(); d.add([s])
  d.checkpoint(); d.shapes = []; d.selection = []
  d.undo(); expect(d.shapes).toHaveLength(1); expect(d.selection).toEqual([s.id])
  d.undo(); expect(d.shapes).toHaveLength(0)
  d.redo(); expect(d.shapes).toHaveLength(1)
})
