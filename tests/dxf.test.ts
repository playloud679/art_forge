import { expect, test } from 'vitest'
import { parseDxf } from '../src/core/dxf'
import { toDxf } from '../src/core/ops'
import type { Pt } from '../src/core/types'

/** A DXF text from (code, value) pairs inside an ENTITIES section; `eol` to test CR LF files. */
const dxf = (pairs: (string | number)[], eol = '\n') =>
  ['0', 'SECTION', '2', 'ENTITIES', ...pairs.map(String), '0', 'ENDSEC', '0', 'EOF', ''].join(eol)
const near = (p: Pt, x: number, y: number) => { expect(p.x).toBeCloseTo(x, 6); expect(p.y).toBeCloseTo(y, 6) }

test('LINE, CIRCLE and ARC (angles in degrees, counter-clockwise)', () => {
  const [l, c, a] = parseDxf(dxf([0, 'LINE', 8, '0', 10, 1, 20, 2, 11, 5, 21, 6,
    0, 'CIRCLE', 10, 10, 20, 0, 40, 3,
    0, 'ARC', 10, 0, 20, 0, 40, 2, 50, 0, 51, 90]))
  expect(l!.pts).toEqual([{ x: 1, y: 2 }, { x: 5, y: 6 }]); expect(l!.closed).toBe(false)
  expect(c!.closed).toBe(true); expect(c!.pts).toHaveLength(72)
  for (const p of c!.pts) expect(Math.hypot(p.x - 10, p.y)).toBeCloseTo(3, 9)
  near(a!.pts[0]!, 2, 0); near(a!.pts[a!.pts.length - 1]!, 0, 2); expect(a!.pts.length).toBeGreaterThanOrEqual(9)
})

test('an ARC across 0° goes the short way round', () => {
  const [a] = parseDxf(dxf([0, 'ARC', 10, 0, 20, 0, 40, 1, 50, 350, 51, 10]))
  for (const p of a!.pts) expect(p.x).toBeGreaterThan(0.98)          // never through the left side
})

test('LWPOLYLINE: closed flag and bulges (a slot of two half circles)', () => {
  // (0,0) → (10,0) straight, bulge 1 = half circle counter-clockwise to (10,4), straight back, half circle to the start
  const [s] = parseDxf(dxf([0, 'LWPOLYLINE', 90, 4, 70, 1, 10, 0, 20, 0, 10, 10, 20, 0, 42, 1, 10, 10, 20, 4, 10, 0, 20, 4, 42, 1]))
  expect(s!.closed).toBe(true)
  const xs = s!.pts.map(p => p.x), ys = s!.pts.map(p => p.y)
  expect(Math.max(...xs)).toBeCloseTo(12, 2); expect(Math.min(...xs)).toBeCloseTo(-2, 2)   // the half circles bulge out by r = 2
  expect(Math.min(...ys)).toBeCloseTo(0, 9); expect(Math.max(...ys)).toBeCloseTo(4, 9)
  const right = s!.pts.filter(p => p.x > 10)
  for (const p of right) expect(Math.hypot(p.x - 10, p.y - 2)).toBeCloseTo(2, 9)
})

test('a negative bulge turns clockwise', () => {
  const [s] = parseDxf(dxf([0, 'LWPOLYLINE', 70, 0, 10, 0, 20, 0, 42, -1, 10, 4, 20, 0]))
  expect(Math.max(...s!.pts.map(p => p.y))).toBeCloseTo(2, 2)         // from left to right clockwise: over the top
  near(s!.pts[s!.pts.length - 1]!, 4, 0)
})

test('old-style POLYLINE with VERTEX entities up to SEQEND, CR LF line ends', () => {
  const ss = parseDxf(dxf([0, 'POLYLINE', 66, 1, 70, 1, 0, 'VERTEX', 10, 0, 20, 0, 0, 'VERTEX', 10, 5, 20, 0, 0, 'VERTEX', 10, 5, 20, 5,
    0, 'SEQEND', 0, 'LINE', 10, 0, 20, 0, 11, 1, 21, 1], '\r\n'))
  expect(ss).toHaveLength(2)
  expect(ss[0]!.closed).toBe(true); expect(ss[0]!.pts).toEqual([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }])
})

test('extrusion (0,0,-1) mirrors X, as AutoCAD writes mirrored arcs', () => {
  const [c] = parseDxf(dxf([0, 'CIRCLE', 10, 10, 20, 0, 40, 1, 210, 0, 220, 0, 230, -1]))
  const cx = c!.pts.reduce((s, p) => s + p.x, 0) / c!.pts.length
  expect(cx).toBeCloseTo(-10, 6)
})

test('only the ENTITIES section is read; unknown entities are skipped; text after EOF ignored', () => {
  const text = ['0', 'SECTION', '2', 'BLOCKS', '0', 'LINE', '10', '0', '20', '0', '11', '9', '21', '9', '0', 'ENDSEC', ''].join('\n')
    + dxf([0, 'SPLINE', 10, 0, 20, 0, 0, 'LINE', 10, 0, 20, 0, 11, 2, 21, 0]) + '\n\n'
  const ss = parseDxf(text)
  expect(ss).toHaveLength(1); expect(ss[0]!.pts[1]).toEqual({ x: 2, y: 0 })
})

test('our own DXF export reads back the same', () => {
  const shapes = [{ id: 1, pts: [{ x: 0, y: 0 }, { x: 3.5, y: 0 }, { x: 3.5, y: 2.25 }], closed: true }, { id: 2, pts: [{ x: -1, y: -1 }, { x: 7, y: 8 }], closed: false }]
  expect(parseDxf(toDxf(shapes)).map(s => ({ pts: s.pts, closed: s.closed }))).toEqual(shapes.map(s => ({ pts: s.pts, closed: s.closed })))
})

test('binary or non-DXF text is refused', () => {
  expect(() => parseDxf('AutoCAD Binary DXF\r\n\x1a\x00')).toThrow(/not a DXF/)
})
