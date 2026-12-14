import { expect, test } from 'vitest'
import { arcDims, bboxDims, circleDims, editDim, editable, ellipseDims, polygonDims, polylineDims, rectDims, starDims } from '../src/core/dims'
import { bboxOf, mk } from '../src/core/ops'
import { circle, polygon, rectangle, star } from '../src/core/create'

const texts = (d: { text: string }[]) => d.map(x => x.text)

test('rect has width, height, radius and angle quotes', () => {
  expect(texts(rectDims(0, 0, 60, 40) as any)).toEqual(['60', '40'])
  expect(texts(rectDims(0, 0, 60.256, 40, 5, 30) as any)).toEqual(['60.26', '40', 'R5', '30°'])
})
test('rotated rect quote follows the edge', () => {
  const d = rectDims(0, 0, 10, 10, 0, 90)[0]!
  expect(d.t === 'lin' && Math.abs(d.b.x) < 1e-9 && Math.abs(d.b.y - 10) < 1e-9).toBe(true)
})
test('circle shows radius and diameter', () => expect(circleDims({ x: 0, y: 0 }, 20)[0]!).toMatchObject({ t: 'rad', text: 'R20  Ø40' }))
test('ellipse width and height', () => expect(texts(ellipseDims({ x: 0, y: 0 }, 60, 30) as any)).toEqual(['60', '30']))
test('polygon and star carry counts', () => {
  expect((polygonDims({ x: 0, y: 0 }, 25, 5)[0] as any).text).toBe('R25  5 sides')
  expect(texts(starDims({ x: 0, y: 0 }, 30, 13, 5) as any)).toEqual(['Ro 30  5 points', 'Ri 13'])
})
test('arc radius and swept angle', () => expect(texts(arcDims({ x: 0, y: 0 }, { x: 10, y: 0 }, 10, -270) as any)).toEqual(['R10', '270°']))
test('polyline lengths and last angle', () => expect(texts(polylineDims([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]) as any)).toEqual(['10', '10', '90°']))
test('bbox quotes of a selection', () => expect(texts(bboxDims([mk([{ x: 1, y: 1 }, { x: 11, y: 1 }, { x: 11, y: 6 }], true)]) as any)).toEqual(['10', '5']))

test('editing the width stretches along X from the left edge', () => {
  const sh = [mk([{ x: 10, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 5 }, { x: 10, y: 5 }], true)]
  const r = editDim(bboxDims(sh), 0, 50, sh)!
  expect(bboxOf(r.shapes)).toEqual({ x0: 10, y0: 0, x1: 60, y1: 5 })
  expect(texts(r.dims as any)).toEqual(['50', '5'])
})
test('a rounded rectangle keeps its corners when resized', () => {
  const s = rectangle({ x: 0, y: 0, w: 40, h: 20, radius: 5 }), d = rectDims(0, 0, 40, 20, 5)
  const r = editDim(d, 0, 60, [s])!, b = bboxOf(r.shapes)!
  expect(b.x1 - b.x0).toBeCloseTo(60); expect(b.y1 - b.y0).toBeCloseTo(20)
  expect(texts(r.dims as any)).toEqual(['60', '20', 'R5'])
  expect(editable(d[2]!)).toBe(false)
  expect(editDim(d, 0, 8, [s])).toBeNull()       // narrower than the two corners
})
test('editing a radius: circle grows, star moves only its inner points', () => {
  const c = editDim(circleDims({ x: 1, y: 1 }, 10), 0, 15, [circle({ x: 1, y: 1 }, 10)])!
  expect(bboxOf(c.shapes)!.x1).toBeCloseTo(16); expect(c.dims[0]!.text).toBe('R15  Ø30')
  const st = editDim(starDims({ x: 0, y: 0 }, 30, 13, 5), 1, 20, [star({ x: 0, y: 0 }, 30, 13, 5)])!
  const rs = st.shapes[0]!.pts.map(p => +Math.hypot(p.x, p.y).toFixed(6))
  expect(new Set(rs)).toEqual(new Set([30, 20])); expect(texts(st.dims as any)).toEqual(['Ro 30  5 points', 'Ri 20'])
  expect(editDim(polygonDims({ x: 0, y: 0 }, 25, 5), 0, -1, [polygon({ x: 0, y: 0 }, 25, 5)])).toBeNull()
})
