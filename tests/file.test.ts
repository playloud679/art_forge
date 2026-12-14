import { expect, test } from 'vitest'
import { Doc } from '../src/core/doc'
import { DEFAULT_T, parseProject, serialize } from '../src/core/file'
import { newId, rectShape } from '../src/core/ops'
import { makeToolpath, movesOf } from '../src/core/toolpaths'
import type { OpParams } from '../src/core/types'

const P: OpParams = { kind: 'pocket', tool: { name: 'Fresa 3', diameter: 3, spindle: 10000, feed: 800, plunge: 250 }, depth: 4, passDepth: 2, safeZ: 5, stepover: 0.4, multi: 'areas', areas: [0, 2] }
const box = (a: number, b: number, c: number, d: number) => rectShape({ x: a, y: b }, { x: c, y: d })

function sampleDoc() {
  const d = new Doc()
  const a = box(0, 0, 50, 50), b = box(30, 0, 80, 50); b.color = '#d80e22'
  d.add([a, b]); d.page = { w: 300, h: 200, t: 12 }; d.color = '#3142dd'
  d.addToolpath(makeToolpath([a, b], P, 'Tasca scelta'))
  return d
}

test('save and open give back the same project, toolpaths included', () => {
  const d = sampleDoc(), text = d.toFileText()
  const d2 = new Doc(); d2.loadFileText(text)
  expect(d2.shapes).toEqual(d.shapes); expect(d2.page).toEqual({ w: 300, h: 200, t: 12 }); expect(d2.color).toBe('#3142dd')
  expect(d2.toolpaths).toHaveLength(1)
  expect(d2.toolpaths[0]!.name).toBe('Tasca scelta'); expect(d2.toolpaths[0]!.params).toEqual(P); expect(d2.toolpaths[0]!.visible).toBe(true)
  // the loaded toolpath machines exactly the same moves as the original
  expect(movesOf(d2.toolpaths[0]!)).toEqual(movesOf(d.toolpaths[0]!))
})

test('unsaved work is detected, and clears on save and load', () => {
  const d = sampleDoc(); expect(d.dirty).toBe(true)
  d.markSaved(); expect(d.dirty).toBe(false)
  d.selection = [d.shapes[0]!.id]; expect(d.dirty).toBe(false)           // selecting is not a change
  d.shapes[0]!.pts[0]!.x = 5; expect(d.dirty).toBe(true)
  const d2 = new Doc(); d2.loadFileText(d.toFileText()); expect(d2.dirty).toBe(false)
})

test('loading clears undo history and selection', () => {
  const d = sampleDoc(); d.checkpoint(); d.selection = [d.shapes[0]!.id]
  d.loadFileText(sampleDoc().toFileText())
  expect(d.selection).toEqual([]); expect(d.tpSel).toEqual([])
  d.undo(); expect(d.shapes).toHaveLength(2)                               // nothing to undo: the loaded content stays
})

test('new shapes never reuse an id from the loaded file', () => {
  const text = serialize({ page: { w: 200, h: 150, t: 18 }, color: '', toolpaths: [], shapes: [{ id: 5_000_000, pts: box(0, 0, 1, 1).pts, closed: true }, { id: 5_000_000, pts: box(2, 2, 3, 3).pts, closed: true }] })
  const d = new Doc(); d.loadFileText(text)
  const ids = d.shapes.map(s => s.id)
  expect(new Set(ids).size).toBe(2)                                         // the duplicate was renumbered
  expect(newId()).toBeGreaterThan(Math.max(...ids))
})

test('files that are not projects are refused with a clear message', () => {
  expect(() => parseProject('not json')).toThrow(/cannot be read/)
  expect(() => parseProject('{"format":"other"}')).toThrow(/not an ArtForge project/)
  expect(() => parseProject(JSON.stringify({ format: 'art_forge', version: 99 }))).toThrow(/newer version/)
})

test('damaged parts are dropped instead of breaking the whole file', () => {
  const bad = { format: 'art_forge', version: 1, page: { w: -5, h: 'x' }, color: 'javascript:alert(1)', shapes: [
    { id: 1, closed: true, pts: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] },
    { id: 2, pts: [{ x: 0, y: 0 }] },                                       // one point: not a shape
    { id: 3, pts: [{ x: 'a', y: 1 }, { x: 1, y: 1 }, { x: NaN, y: 2 }] },   // broken points removed, too few left
    'garbage', null,
  ], toolpaths: [{ id: 9, name: '', params: { kind: 'nonsense', tool: { diameter: -1 } }, source: [{ id: 1, closed: true, pts: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }] }] }, { id: 10, source: [] }] }
  const p = parseProject(JSON.stringify(bad))
  expect(p.shapes).toHaveLength(1)
  expect(p.page).toEqual({ w: 200, h: 150, t: DEFAULT_T }); expect(p.color).toBe('')
  expect(p.toolpaths).toHaveLength(1)                                       // the one without source is dropped
  expect(p.toolpaths[0]!.params).toMatchObject({ kind: 'profile-out', tool: { diameter: 6 } })   // safe defaults
  expect(p.toolpaths[0]!.name).toBe('Toolpath')
})

test('projects saved under the old name ArtCraft still open', () => {
  const p = parseProject(JSON.stringify({ format: 'artcraft', version: 1, shapes: [{ id: 1, closed: true, pts: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] }] }))
  expect(p.format).toBe('art_forge'); expect(p.shapes).toHaveLength(1)
})

test('reset gives an empty, clean document', () => {
  const d = sampleDoc(); d.reset()
  expect(d.shapes).toHaveLength(0); expect(d.toolpaths).toHaveLength(0); expect(d.dirty).toBe(false); expect(d.page).toEqual({ w: 200, h: 150, t: DEFAULT_T })
})

test('ramp and tabs survive save/open; older files without them read as plunge and no tabs', () => {
  const d = new Doc()
  d.addToolpath(makeToolpath([box(0, 0, 50, 30)], { ...P, kind: 'profile-out', ramp: 12, tabs: 3, tabWidth: 5, tabHeight: 1.5 }))
  const p = parseProject(d.toFileText()).toolpaths[0]!.params
  expect([p.ramp, p.tabs, p.tabWidth, p.tabHeight]).toEqual([12, 3, 5, 1.5])
  const old = JSON.parse(d.toFileText()); for (const k of ['ramp', 'tabs', 'tabWidth', 'tabHeight']) delete old.toolpaths[0].params[k]
  const q = parseProject(JSON.stringify(old)).toolpaths[0]!.params
  expect([q.ramp, q.tabs, q.tabWidth, q.tabHeight]).toEqual([undefined, undefined, undefined, undefined])
})

test('overcut survives save/open; older files without it read as none', () => {
  const d = new Doc()
  d.addToolpath(makeToolpath([box(0, 0, 50, 30)], { ...P, kind: 'profile-out', overcut: 0.5 }))
  expect(parseProject(d.toFileText()).toolpaths[0]!.params.overcut).toBe(0.5)
  const old = JSON.parse(d.toFileText()); delete old.toolpaths[0].params.overcut
  expect(parseProject(JSON.stringify(old)).toolpaths[0]!.params.overcut).toBeUndefined()
})

test('material thickness: files without it (before 0.6.0) open with the default', () => {
  const p = parseProject(JSON.stringify({ format: 'art_forge', version: 1, page: { w: 100, h: 50 }, shapes: [] }))
  expect(p.page).toEqual({ w: 100, h: 50, t: DEFAULT_T })
  expect(parseProject(JSON.stringify({ format: 'art_forge', version: 1, page: { w: 100, h: 50, t: -3 } })).page.t).toBe(DEFAULT_T)
})

test('machine zero, cutting direction and allowance survive save/open; older files read as defaults', () => {
  const d = new Doc(); d.page = { w: 100, h: 50, t: 12, xy: 'c', z0: 'bottom' }
  d.addToolpath(makeToolpath([rectShape({ x: 0, y: 0 }, { x: 10, y: 10 })], { kind: 'pocket', tool: { name: '', diameter: 3, spindle: 1, feed: 1, plunge: 1 }, depth: 3, passDepth: 3, safeZ: 5, stepover: 0.4, dir: 'conv', allowance: 0.3 }))
  const p = parseProject(d.toFileText())
  expect(p.page).toEqual({ w: 100, h: 50, t: 12, xy: 'c', z0: 'bottom' })
  expect(p.toolpaths[0]!.params).toMatchObject({ dir: 'conv', allowance: 0.3 })
  const q = parseProject(JSON.stringify({ format: 'art_forge', version: 1, page: { w: 1, h: 1, xy: 'zz', z0: 'x' }, toolpaths: [{ source: [{ id: 1, closed: true, pts: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] }], params: { kind: 'pocket', dir: 'sideways', allowance: -1 } }] }))
  expect(q.page).toEqual({ w: 1, h: 1, t: DEFAULT_T }); expect(q.toolpaths[0]!.params.dir).toBeUndefined(); expect(q.toolpaths[0]!.params.allowance).toBeUndefined()
})
