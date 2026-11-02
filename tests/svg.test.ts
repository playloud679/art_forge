import { describe, expect, it } from 'vitest'
import { parsePathData, parseSvg, parseTransform } from '../src/core/svg'
import { bboxOf } from '../src/core/ops'

const svg = (body: string, root = 'width="100mm" height="50mm" viewBox="0 0 100 50"') => `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" ${root}>${body}</svg>`

describe('parsePathData', () => {
  it('absolute and relative lines, implicit repeats, H/V, Z closes', () => {
    const [p] = parsePathData('M10,10 l10 0 0 10 H10 z', 1)
    expect(p!.closed).toBe(true)
    expect(p!.pts).toEqual([{ x: 10, y: 10 }, { x: 20, y: 10 }, { x: 20, y: 20 }, { x: 10, y: 20 }])
  })
  it('several subpaths; an open one stays open', () => {
    const s = parsePathData('M0 0L5 0M10 0L15 0L15 5Z', 1)
    expect(s.map(q => q.closed)).toEqual([false, true])
  })
  it('cubic curves end exactly on their end point', () => {
    const [p] = parsePathData('M0 0C0 10 10 10 10 0', 0.5)
    expect(p!.pts.length).toBeGreaterThan(10); expect(p!.pts[p!.pts.length - 1]).toEqual({ x: 10, y: 0 })
  })
  it('arcs: a half circle with flags written without separators', () => {
    const [p] = parsePathData('M0 0a5 5 0 0110 0', 0.2)
    const mid = p!.pts[Math.floor(p!.pts.length / 2)]!
    expect(Math.hypot(mid.x - 5, mid.y)).toBeCloseTo(5, 1); expect(p!.pts[p!.pts.length - 1]).toEqual({ x: 10, y: 0 })
  })
})

describe('parseTransform', () => {
  it('composes left to right', () => {
    expect(parseTransform('translate(10 5) scale(2)')).toEqual([2, 0, 0, 2, 10, 5])
    const r = parseTransform('rotate(90)')
    expect(r[0]).toBeCloseTo(0); expect(r[1]).toBeCloseTo(1); expect(r[2]).toBeCloseTo(-1)
  })
})

describe('parseSvg', () => {
  it('mm page: units are mm, Y flipped so the bottom of the page is y = 0', () => {
    const s = parseSvg(svg('<rect x="10" y="5" width="20" height="10"/>'))
    expect(s).toHaveLength(1); expect(s[0]!.closed).toBe(true)
    expect(bboxOf(s)).toEqual({ x0: 10, y0: 35, x1: 30, y1: 45 })
  })
  it('viewBox scaled to the physical size; plain pixels are 96 per inch', () => {
    expect(bboxOf(parseSvg(svg('<line x1="0" y1="0" x2="100" y2="0"/>', 'width="50mm" height="25mm" viewBox="0 0 100 50"')))!.x1).toBeCloseTo(50)
    expect(bboxOf(parseSvg(svg('<line x1="0" y1="0" x2="96" y2="0"/>', 'width="96" height="96"')))!.x1).toBeCloseTo(25.4)
  })
  it('group and element transforms, circles, polygons; defs, hidden and text are ignored', () => {
    const s = parseSvg(svg(`<defs><rect width="5" height="5"/></defs><g transform="translate(50 25)"><circle r="10"/><polygon points="0,0 5,0 5,5" transform="scale(2)"/></g>
      <rect width="9" height="9" style="display:none"/><text x="1" y="1">ciao</text><!-- <rect width="1" height="1"/> -->`))
    expect(s).toHaveLength(2)
    const c = bboxOf([s[0]!])!
    expect(c.x0).toBeCloseTo(40, 1); expect(c.x1).toBeCloseTo(60, 1); expect(c.y0).toBeCloseTo(15, 1)
    expect(bboxOf([s[1]!])).toEqual({ x0: 50, y0: 15, x1: 60, y1: 25 })
  })
  it('rounded rectangles keep their corners round', () => {
    const [r] = parseSvg(svg('<rect x="0" y="0" width="20" height="10" rx="3"/>'))
    expect(r!.pts.length).toBeGreaterThan(12); expect(bboxOf([r!])).toEqual({ x0: 0, y0: 40, x1: 20, y1: 50 })
  })
  it('without a page size the drawing is placed at the origin', () => {
    expect(bboxOf(parseSvg('<svg><path d="M100 100h10v10h-10z"/></svg>'))!.x0).toBe(0)
  })
  it('refuses what is not an SVG drawing', () => {
    expect(() => parseSvg('hello')).toThrow(/non è un disegno SVG/)
    expect(() => parseSvg(svg('<text>solo testo</text>'))).toThrow(/non contiene tracciati/)
  })
})
