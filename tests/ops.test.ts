import { describe, expect, it, test } from 'vitest'
import { align, assertFinite, bboxOf, centerOf, polarSeries, booleanOp, crossingsNear, distribute, join, mk, move, polarArray, rectShape, rotate, scale, offsetShape, segIntersect } from '../src/core/ops'
import { Doc } from '../src/core/doc'
import { circle, rectangle } from '../src/core/create'
import { makeToolpath } from '../src/core/toolpaths'
import type { Shape } from '../src/core/types'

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

test('segIntersect: crossing, touching end, miss, parallel', () => {
  const P = (x: number, y: number) => ({ x, y })
  expect(segIntersect(P(0, 0), P(10, 10), P(0, 10), P(10, 0))).toEqual({ x: 5, y: 5 })
  expect(segIntersect(P(0, 0), P(10, 0), P(5, 0), P(5, 5))).toEqual({ x: 5, y: 0 })   // T junction
  expect(segIntersect(P(0, 0), P(4, 4), P(0, 10), P(10, 0))).toBeNull()                // lines cross beyond the segment
  expect(segIntersect(P(0, 0), P(10, 0), P(0, 1), P(10, 1))).toBeNull()
  expect(segIntersect(P(0, 0), P(10, 0), P(2, 0), P(8, 0))).toBeNull()                 // collinear overlap: no single point
})

test('crossingsNear: only crossings within tolerance of the cursor', () => {
  const P = (x: number, y: number) => ({ x, y })
  const segs: [{ x: number; y: number }, { x: number; y: number }][] = [[P(0, 5), P(20, 5)], [P(5, 0), P(5, 20)], [P(15, 0), P(15, 20)]]
  expect(crossingsNear(segs, P(5.5, 5.4), 1)).toEqual([{ x: 5, y: 5 }])
  expect(crossingsNear(segs, P(10, 5), 1)).toEqual([])
})

test('clipboard: copy/paste steps away from the originals, cut then paste goes back in place', () => {
  const d = new Doc(), a = r(0, 0, 10, 10)
  d.add([a])
  expect(d.canPaste).toBe(false)
  expect(d.copy()).toBe(true)
  a.pts[0]!.x = 99                                            // later edits do not reach the copy
  d.paste(); d.paste()
  expect(d.shapes.length).toBe(3)
  const [p1, p2] = d.shapes.slice(1)
  expect(p1!.pts[0]).toEqual({ x: 5, y: -5 }); expect(p2!.pts[0]).toEqual({ x: 10, y: -10 })
  expect(new Set(d.shapes.map(s => s.id)).size).toBe(3)
  expect(d.selection).toEqual([p2!.id])                       // the pasted copy is selected
  d.selection = [p2!.id]; d.cut()
  expect(d.shapes.length).toBe(2)
  d.paste()
  expect(d.shapes[2]!.pts[0]).toEqual({ x: 10, y: -10 })
})

describe('polarSeries', () => {
  const sq = () => rectShape({ x: -1, y: -1 }, { x: 1, y: 1 })
  const centres = (ss: Shape[]) => ss.map(s => centerOf(bboxOf([s])!)).map(p => ({ x: +p.x.toFixed(6) + 0, y: +p.y.toFixed(6) + 0 }))
  it('an object sitting on the centre is pushed out to the radius (straight up), copies around the full turn', () => {
    const { first, copies } = polarSeries([sq()], { x: 0, y: 0 }, 4, 360, 10)
    expect(centres(first)).toEqual([{ x: 0, y: 10 }])
    expect(centres(copies)).toEqual([{ x: -10, y: 0 }, { x: 0, y: -10 }, { x: 10, y: 0 }])
  })
  it('radius 0 keeps the current distance; the original keeps its id, copies get new ones', () => {
    const s = move([sq()], 5, 0)
    const { first, copies } = polarSeries(s, { x: 0, y: 0 }, 2, 360)
    expect(first[0]!.id).toBe(s[0]!.id); expect(centres(copies)).toEqual([{ x: -5, y: 0 }]); expect(copies[0]!.id).not.toBe(s[0]!.id)
  })
  it('an open arc spreads the items from the first to the last angle', () => {
    expect(centres(polarSeries(move([sq()], 10, 0), { x: 0, y: 0 }, 3, 180).copies)).toEqual([{ x: 0, y: 10 }, { x: -10, y: 0 }])
  })
  it('without rotation the copies stay upright', () => {
    const tall = [rectShape({ x: 9, y: -1 }, { x: 11, y: 3 })]       // 2 wide, 4 high
    const [up] = polarSeries(tall, { x: 0, y: 0 }, 4, 360, 0, false).copies
    const b = bboxOf([up!])!
    expect(b.x1 - b.x0).toBeCloseTo(2); expect(b.y1 - b.y0).toBeCloseTo(4)
    const [turned] = polarSeries(tall, { x: 0, y: 0 }, 4, 360).copies
    const t = bboxOf([turned!])!
    expect(t.x1 - t.x0).toBeCloseTo(4)
  })
})

test('NaN or infinite points never become a shape or enter the document', () => {
  expect(() => mk([{ x: 0, y: 0 }, { x: NaN, y: 1 }], false)).toThrow(/invalid geometry: vector \d+ has a point that is not a finite number \(x NaN, y 1\)/)
  expect(() => circle({ x: NaN, y: 50 }, 15)).toThrow(/invalid geometry/)
  expect(() => rectangle({ x: 0, y: 0, w: Infinity, h: 5 })).toThrow(/x Infinity/)
  const doc = new Doc(), ok = rectShape({ x: 0, y: 0 }, { x: 10, y: 10 })
  const bad: Shape = { id: 77, closed: true, pts: [{ x: 0, y: 0 }, { x: 1, y: -Infinity }, { x: 2, y: 0 }] }
  doc.add([ok])
  expect(() => doc.add([bad])).toThrow('invalid geometry: vector 77 has a point that is not a finite number (x 1, y -Infinity)')
  doc.selection = [ok.id]
  expect(() => doc.replaceSelected([bad])).toThrow(/vector 77/)
  const tp = makeToolpath([bad], { kind: 'profile-on', tool: { name: 'T', diameter: 3, spindle: 1, feed: 1, plunge: 1 }, depth: 1, passDepth: 1, safeZ: 5, stepover: 0.4 })
  expect(() => doc.addToolpath(tp)).toThrow(/vector 77/)
  expect(() => doc.load({ format: 'art_forge', version: 1, savedAt: '', page: doc.page, color: '', shapes: [bad], toolpaths: [] })).toThrow(/vector 77/)
  expect(doc.shapes.map(s => s.id)).toEqual([ok.id])                       // nothing changed
  expect(doc.selection).toEqual([ok.id])
  expect(doc.toolpaths).toEqual([])
  expect(assertFinite([ok])).toEqual([ok])
})
