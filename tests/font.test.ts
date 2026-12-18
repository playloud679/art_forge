import { existsSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { flattenContour, parseFont, textShapes, type Font } from '../src/core/font'
import { bboxOf } from '../src/core/ops'
import type { Poly } from '../src/core/types'

const area = (p: Poly) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a.x * b.y - b.x * a.y }, 0) / 2
const sq = (x0: number, y0: number, x1: number, y1: number, cw: boolean) => {
  const p = [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }]   // clockwise, as TrueType
  return cw ? p : p.reverse()
}
// a fake 1000-unit font: «H» a 700-high bar, «O» a square ring (TrueType convention: outer clockwise, hole counter-clockwise), space
const fake: Font = {
  unitsPerEm: 1000, ascender: 800, descender: -200, lineGap: 0,
  glyphIndex: cp => ({ 0x48: 1, 0x4f: 2, 0x20: 3 } as Record<number, number>)[cp] ?? 0,
  advance: g => [500, 600, 800, 250][g]!,
  outline: g => g === 1 ? [sq(0, 0, 500, 700, true)] : g === 2 ? [sq(0, 0, 700, 700, true), sq(100, 100, 600, 600, false)] : [],
}

describe('flattenContour', () => {
  it('keeps straight contours as they are', () => {
    expect(flattenContour(sq(0, 0, 10, 10, true), 1)).toHaveLength(4)
  })
  it('turns off-curve points into quadratic arcs, with implied midpoints', () => {
    // a «circle» of 4 off-curve points: all on-curve points are implied
    const c = [{ x: 10, y: 0, on: false }, { x: 10, y: 10, on: false }, { x: 0, y: 10, on: false }, { x: 0, y: 0, on: false }]
    const p = flattenContour(c, 0.5)
    expect(p.length).toBeGreaterThan(20)
    for (const q of p) expect(Math.hypot(q.x - 5, q.y - 5)).toBeGreaterThan(3.5)   // rounded, never cutting the corners to the centre
    expect(p[0]).toEqual({ x: 5, y: 0 })
  })
})

describe('textShapes', () => {
  it('scales so that capitals are as high as asked, letters side by side', () => {
    const s = textShapes(fake, 'H H', { height: 10 })
    expect(s).toHaveLength(2)
    const b = bboxOf(s)!
    expect(b.y1 - b.y0).toBeCloseTo(10); expect(b.x0).toBeCloseTo(0)
    expect(bboxOf([s[1]!])!.x0).toBeCloseTo((600 + 250) / 70)   // advance of H + space
  })
  it('outer contours counter-clockwise, holes clockwise, all closed', () => {
    const s = textShapes(fake, 'O', { height: 7 })
    expect(s.map(q => Math.sign(area(q.pts)))).toEqual([1, -1]); expect(s.every(q => q.closed)).toBe(true)
  })
  it('lines go down; centred lines are centred; missing characters are skipped', () => {
    const s = textShapes(fake, 'HHO\nH?', { height: 7, align: 'center' })
    expect(s).toHaveLength(5)
    const last = bboxOf([s[4]!])!
    expect(last.y0).toBeCloseTo(-10); expect(last.x0).toBeCloseTo((600 + 600 + 800 - 600) / 2 / 100)
  })
})

const ARIAL = '/System/Library/Fonts/Supplemental/Arial.ttf', OTF = '/System/Library/Fonts/Supplemental/Futura.ttc'
describe.skipIf(!existsSync(ARIAL))('a real TrueType font (Arial, macOS)', () => {
  // read in beforeAll: the describe body runs at collection even when skipped (no Arial on Linux CI)
  let font: Font
  beforeAll(() => { const buf = readFileSync(ARIAL); font = parseFont(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)) })
  it('reads metrics, the character map and outlines', () => {
    expect(font.unitsPerEm).toBe(2048)
    const g = font.glyphIndex(0x41)
    expect(g).toBeGreaterThan(0); expect(font.outline(g)).toHaveLength(2)              // «A»: outside and the triangle hole
  })
  it('builds accented letters from components', () => {
    const s = textShapes(font, 'è', { height: 10 })
    expect(s.length).toBe(3)                                                          // e (2 contours) + the accent
  })
  it('capital height matches', () => {
    const b = bboxOf(textShapes(font, 'H', { height: 25 }))!
    expect(b.y1 - b.y0).toBeCloseTo(25, 1)
  })
})

describe('parseFont refuses what it cannot read', () => {
  it('not a font', () => { expect(() => parseFont(new Uint8Array(64).buffer)).toThrow(/not a (TrueType )?font/) })
  it.skipIf(!existsSync(OTF))('a collection opens on its first font', () => {
    const b = readFileSync(OTF)
    try { expect(parseFont(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)).unitsPerEm).toBeGreaterThan(0) }
    catch (e) { expect((e as Error).message).toMatch(/CFF|TrueType/) }                  // or a clear refusal if its outlines are CFF
  })
})

describe('the built-in font (src/assets/fonts/sans.ttf)', () => {
  const buf = readFileSync(new URL('../src/assets/fonts/sans.ttf', import.meta.url))
  const font = parseFont(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
  it('is a TrueType font with Latin letters, accents and the euro', () => {
    for (const ch of 'AZaz09àèéìòùÀÉçñß€–’…') expect(font.glyphIndex(ch.codePointAt(0)!), ch).toBeGreaterThan(0)
  })
  it('makes closed vectors of the right capital height', () => {
    const b = bboxOf(textShapes(font, 'H', { height: 25 }))!
    expect(b.y1 - b.y0).toBeCloseTo(25, 1)
    expect(textShapes(font, 'pippo', { height: 10 }).length).toBe(10)                // p ×3, i and o: 2 contours each
  })
})

describe('the Google Fonts list (src/assets/fonts/google.json)', () => {
  const g = JSON.parse(readFileSync(new URL('../src/assets/fonts/google.json', import.meta.url), 'utf8')) as { sha: string; cats: Record<string, [string, string][]> }
  const all = Object.values(g.cats).flat()
  it('is pinned to one commit and lists TrueType files by family', () => {
    expect(g.sha).toMatch(/^[0-9a-f]{40}$/)
    expect(all.length).toBeGreaterThan(1000)
    for (const [name, path] of all) { expect(name).toBeTruthy(); expect(path).toMatch(/^(ofl|apache|ufl)\/[^/]+\/[^/]+\.ttf$/) }
    expect(new Set(all.map(e => e[1])).size).toBe(all.length)
  })
  it('has the usual categories', () => {
    expect(Object.keys(g.cats).sort()).toEqual(['Display', 'Handwriting', 'Monospace', 'Sans serif', 'Serif'])
    expect(all.find(e => e[0] === 'Roboto')?.[1]).toMatch(/^ofl\/roboto\//)
  })
})
