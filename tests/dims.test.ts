import { expect, test } from 'vitest'
import { arcDims, bboxDims, circleDims, ellipseDims, polygonDims, polylineDims, rectDims, starDims } from '../src/core/dims'
import { mk } from '../src/core/ops'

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
  expect((polygonDims({ x: 0, y: 0 }, 25, 5)[0] as any).text).toBe('R25  5 lati')
  expect(texts(starDims({ x: 0, y: 0 }, 30, 13, 5) as any)).toEqual(['Re 30  5 punte', 'Ri 13'])
})
test('arc radius and swept angle', () => expect(texts(arcDims({ x: 0, y: 0 }, { x: 10, y: 0 }, 10, -270) as any)).toEqual(['R10', '270°']))
test('polyline lengths and last angle', () => expect(texts(polylineDims([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]) as any)).toEqual(['10', '10', '90°']))
test('bbox quotes of a selection', () => expect(texts(bboxDims([mk([{ x: 1, y: 1 }, { x: 11, y: 1 }, { x: 11, y: 6 }], true)]) as any)).toEqual(['10', '5']))
