// window.artforge mounted on a Doc in Node: argument checks, the document unchanged after an error, the documented examples.
// Docs: docs/modules/ui/api.md
import { readFileSync } from 'node:fs'
import { beforeEach, expect, test, vi } from 'vitest'

const store = new Map<string, string>()
vi.stubGlobal('window', {})
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })
const { Doc } = await import('../src/core/doc')
const { API_DIRECT, API_OPTIONS, mountApi } = await import('../src/ui/api')
const { nearest } = await import('../src/ui/args')

let doc: InstanceType<typeof Doc>, af: ReturnType<typeof mountApi>
beforeEach(() => { store.clear(); doc = new Doc(); af = mountApi(doc, { afterPage: () => {}, fit: () => {} }) })
const err = (f: () => unknown) => { try { f() } catch (e) { return (e as Error).message } return 'no error' }
/** A pocket on every vector of the document (shapes is required since 0.26.0). */
const tp = () => ({ kind: 'pocket', tool: 'Flat Ø6 2F', depth: 8, shapes: doc.shapes.map(s => s.id) }) as const

test('the repro: circle() with cx/cy fails at once and suggests "x"', () => {
  af.page({ w: 200, h: 150, t: 18, mat: 'mdf' })
  expect(err(() => af.circle({ cx: 50, cy: 50, r: 15 } as never))).toBe('artforge: unknown option "cx" for circle(); valid: x, y, r. Did you mean "x"?')
  expect(doc.shapes).toEqual([])
})

test('unknown options are refused by every call that takes an options object, with the valid names', () => {
  af.rect({ x: 0, y: 0, w: 50, h: 40 })
  const calls: Record<string, (o: object) => unknown> = {
    rect: o => af.rect(o as never), circle: o => af.circle(o as never), ellipse: o => af.ellipse(o as never),
    polygon: o => af.polygon(o as never), star: o => af.star(o as never), machine: o => af.machine(o as never),
    gcode: o => af.gcode(undefined, undefined, o as never), toolpath: o => af.toolpath(o as never), page: o => af.page(o as never),
    tool: o => af.cutData(o as never),
  }
  for (const [fn, f] of Object.entries(calls)) expect(err(() => f({ bogus: 1 })), fn).toMatch(/^artforge: unknown option "bogus" for \w+\(\)( "tool")?; valid: /)
  for (const fn of Object.keys(API_OPTIONS)) expect(Object.keys(calls), fn).toContain(fn)
  expect(err(() => af.rect({ x: 0, y: 0, width: 5, h: 5 } as never))).toMatch(/Did you mean "w"\?|missing/)
  expect(err(() => af.toolpath({ ...tp(), dpth: 3 } as never))).toMatch(/unknown option "dpth" for toolpath\(\); valid: kind, shapes, depth, tool, .*Did you mean "depth"\?$/)
  expect(err(() => af.circle({ x: 1, y: 1, radius: 3 } as never))).toMatch(/Did you mean "r"\?$/)
  expect(err(() => af.machine({ rpmmax: 1 } as never))).toMatch(/Did you mean "rpmMax"\?$/)
  expect(nearest('zzz', ['x', 'y', 'r'])).toBeUndefined()
})

test('missing required options are named', () => {
  expect(err(() => af.circle({ x: 1, y: 1 } as never))).toBe('artforge: missing required option "r" for circle().')
  expect(err(() => af.rect({ x: 1, y: 1, w: 3 } as never))).toBe('artforge: missing required option "h" for rect().')
  expect(err(() => af.toolpath({ kind: 'pocket', tool: 'Flat Ø6 2F', depth: 5 } as never))).toBe('artforge: missing required option "shapes" for toolpath().')
  expect(err(() => af.toolpath({ kind: 'pocket', shapes: 1, tool: 'Flat Ø6 2F' } as never))).toBe('artforge: missing required option "depth" for toolpath().')
  expect(err(() => af.cutData({ diameter: 6 } as never))).toBe('artforge: missing required option "name" for cutData() "tool".')
  expect(err(() => af.circle(undefined as never))).toBe('artforge: circle() takes an options object, got undefined.')
})

test('numbers must be finite, and positive where it matters, with the name and the value in the message', () => {
  expect(err(() => af.circle({ x: NaN, y: 0, r: 5 }))).toBe('artforge: circle(): "x" must be a finite number, got NaN.')
  expect(err(() => af.circle({ x: 0, y: Infinity, r: 5 }))).toBe('artforge: circle(): "y" must be a finite number, got Infinity.')
  expect(err(() => af.circle({ x: 0, y: 0, r: -5 }))).toBe('artforge: circle(): "r" must be a number > 0, got -5.')
  expect(err(() => af.circle({ x: 0, y: 0, r: '5' as never }))).toBe('artforge: circle(): "r" must be a number > 0, got "5".')
  expect(err(() => af.rect({ x: 0, y: 0, w: 0, h: 5 }))).toMatch(/"w" must be a number > 0, got 0/)
  expect(err(() => af.polygon({ x: 0, y: 0, r: 5, n: 2 }))).toMatch(/"n" must be a whole number >= 3, got 2/)
  expect(err(() => af.page({ t: -18 }))).toMatch(/page\(\): "t" must be a number > 0, got -18/)
  af.rect({ x: 0, y: 0, w: 50, h: 40 })
  expect(err(() => af.toolpath({ ...tp(), depth: Infinity }))).toMatch(/"depth" must be a number > 0, got Infinity/)
  expect(err(() => af.toolpath({ ...tp(), tabs: 1.5 }))).toMatch(/"tabs" must be a whole number >= 0, got 1.5/)
  expect(err(() => af.toolpath({ ...tp(), vAngle: 200 }))).toMatch(/"vAngle" must be below 180, got 200/)
  expect(err(() => af.cutData({ name: 'x', diameter: -6 } as never))).toMatch(/cutData\(\) "tool": "diameter" must be a number > 0, got -6/)
  expect(err(() => af.move([doc.shapes[0]!.id], NaN, 0))).toMatch(/move\(\): "dx" must be a finite number, got NaN/)
  expect(err(() => af.offset(doc.shapes[0]!.id, -2))).toMatch(/offset\(\): "dist" must be a number > 0, got -2/)
  expect(err(() => af.polyline([[0, 0], [NaN, 1]]))).toMatch(/polyline\(\): "pts" must be an array of at least 2 points/)
  expect(err(() => af.arc({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0.5 } as never))).toMatch(/arc\(\): "onArc" must be a point/)
  expect(err(() => af.machine({ rpmMin: 30000 }))).toMatch(/"rpmMin" \(30000\) must not be above "rpmMax" \(24000\)/)
  expect(err(() => af.gcode(undefined, undefined, { dwell: -1 }))).toMatch(/gcode\(\): "dwell" must be a number >= 0, got -1/)
})

test('kind, material, post-processor and tool names are checked against their lists', () => {
  af.rect({ x: 0, y: 0, w: 50, h: 40 })
  expect(err(() => af.toolpath({ ...tp(), kind: 'pockt' as never }))).toBe('artforge: toolpath(): "kind" must be one of profile-out, profile-in, profile-on, pocket, drill, vcarve, got "pockt". Did you mean "pocket"?')
  expect(err(() => af.toolpath({ ...tp(), tool: 'Flat 6mm' }))).toMatch(/^artforge: toolpath\(\): unknown tool "Flat 6mm"; valid: Flat Ø1 2F, .*V-bit/)
  expect(err(() => af.toolpath({ ...tp(), material: 'oak' }))).toMatch(/unknown material "oak"; valid: .*mdf/)
  expect(err(() => af.page({ mat: 'mfd' }))).toMatch(/page\(\): unknown material "mfd"; valid: .*Did you mean "mdf"\?$/)
  expect(err(() => af.cutData('Flat Ø6 2F', 'plywod'))).toMatch(/Did you mean "plywood"\?$/)
  expect(err(() => af.tools('vbt' as never))).toMatch(/must be one of flat, ball, vbit, drill, got "vbt". Did you mean "vbit"\?$/)
  expect(err(() => af.boolean(doc.shapes[0]!.id, 'unoin' as never))).toMatch(/Did you mean "union"\?$/)
  af.toolpath(tp())
  expect(err(() => af.gcode('gcode_mn'))).toBe('artforge: gcode(): unknown post-processor "gcode_mn"; valid: gcode_g17_mm, gcode_inch, gcode_mm, grbl_mm, hpgl, mach3_mm. Did you mean "gcode_mm"?')
  expect(err(() => af.removePost('nope'))).toMatch(/removePost\(\): unknown post-processor "nope"/)
  expect(af.toolpath({ ...tp(), tool: 'flat ø6 2f' }).tool).toBe('Flat Ø6 2F')        // library names: any case, as before
})

test('shapes and other ids: one id or an array; a missing one is named', () => {
  const [a] = af.rect({ x: 0, y: 0, w: 50, h: 40 }), [b] = af.circle({ x: 100, y: 50, r: 20 })
  expect(err(() => af.toolpath({ ...tp(), shapes: [a!, 999] }))).toBe(`artforge: toolpath(): no vector with id 999 (vectors: ${a}, ${b}).`)
  expect(err(() => af.toolpath({ ...tp(), shapes: 'all' as never }))).toMatch(/"shapes" must be an id or an array of ids, got "all"/)
  expect(af.toolpath({ ...tp(), shapes: b! }).moves).toBeGreaterThan(0)           // a single id
  expect(err(() => af.move([a!, 7777], 1, 1))).toMatch(/move\(\): no vector with id 7777/)
  expect(err(() => af.gcode('gcode_mm', [4242]))).toMatch(/gcode\(\): no toolpath with id 4242 \(toolpaths: \d+\)/)
  expect(err(() => af.moves(4242))).toMatch(/moves\(\): no toolpath with id 4242/)
  expect(err(() => af.removeToolpaths([4242]))).toMatch(/removeToolpaths\(\): no toolpath with id 4242/)
  expect(err(() => af.select([a!, 5]))).toMatch(/select\(\): no vector with id 5 /)
})

/** Fenced ```js blocks of a Markdown file that call artforge. */
const blocks = (file: string) => [...readFileSync(file, 'utf8').matchAll(/```js\n([\s\S]*?)```/g)].map(m => m[1]!).filter(b => b.includes('artforge.'))
/** Run a documented example: a line ending in `// throws: <message>` must throw an error starting with that message. */
function runExample(code: string) {
  const run = (src: string) => new Function('artforge', src)(af)
  if (!code.includes('// throws:')) return run(code)
  af.rect({ x: 10, y: 10, w: 50, h: 40 })
  for (const line of code.trim().split('\n')) {
    const [stmt, msg] = line.split('// throws: ')
    if (msg) { const e = err(() => run(stmt!)); expect(e.startsWith(msg.trim()), `${stmt}\n${e}`).toBe(true) }
    else run(stmt!)
  }
}

test('the examples of the README and of docs/modules/ui/api.md run as written', () => {
  const all = [...blocks('README.md'), ...blocks('docs/modules/ui/api.md')]
  expect(all.length).toBeGreaterThanOrEqual(3)
  for (const code of all) { doc = new Doc(); af = mountApi(doc, { afterPage: () => {}, fit: () => {} }); runExample(code) }
  // the README example ends with G-code
  doc = new Doc(); af = mountApi(doc, { afterPage: () => {}, fit: () => {} })
  expect(new Function('artforge', blocks('README.md')[0]! + '\nreturn nc')(af)).toMatch(/^G21G90\r?\n/)
})

test('an empty toolpath says why: open vector (which), tool wider than the shape (sizes), invalid geometry', () => {
  const [open] = af.polyline([[0, 0], [40, 0], [40, 30]])
  expect(err(() => af.toolpath({ ...tp(), shapes: open! }))).toBe(`artforge: toolpath(): the toolpath is empty: vector ${open} is open: pocket needs closed vectors (close it, or use profile-on).`)
  const [small] = af.circle({ x: 100, y: 100, r: 2 })
  expect(err(() => af.toolpath({ ...tp(), shapes: small! }))).toBe(`artforge: toolpath(): the toolpath is empty: the tool is too wide for the vectors: Ø6 mm, while the widest (vector ${small}) measures 4 mm on its smallest side.`)
  expect(err(() => af.toolpath({ ...tp(), kind: 'profile-in', allowance: 0.5, tool: 'Flat Ø4 2F', shapes: [small!, open!] })))
    .toBe(`artforge: toolpath(): the toolpath is empty: the tool is too wide for the vectors: Ø4 mm plus 0.5 mm allowance per side, while the widest (vector ${small}) measures 4 mm on its smallest side (skipped: vector ${open} open).`)
  const [flat] = af.polyline([[0, 50], [5, 50], [10, 50]], true)
  expect(err(() => af.toolpath({ ...tp(), shapes: flat! }))).toBe(`artforge: toolpath(): the toolpath is empty: vector ${flat} is not valid geometry: fewer than 3 points, or a closed shape with no area.`)
  expect(doc.toolpaths).toEqual([])
  expect(af.toolpath({ ...tp(), kind: 'profile-on', shapes: open! }).moves).toBeGreaterThan(0)   // open is fine on the line
})

test('a call that fails leaves no vector, toolpath, selection change or undo step behind', () => {
  const [a] = af.rect({ x: 10, y: 10, w: 50, h: 40 })
  af.toolpath({ ...tp(), shapes: a! })
  af.move(a!, 1e308, 0)                                            // far, still finite
  const state = () => JSON.stringify([doc.shapes, doc.toolpaths, doc.selection, doc.tpSel, doc.page])
  const before = state()
  const failing: (() => unknown)[] = [
    () => af.circle({ cx: 50, cy: 50, r: 15 } as never),
    () => af.rect({ x: 0, y: 0, w: -1, h: 1 }),
    () => af.toolpath({ ...tp(), shapes: [a!, 999] }),
    () => af.toolpath({ ...tp(), tool: 'Flat Ø6' }),
    () => af.move(a!, 1e308, 0),                                    // past the largest number: Infinity inside the core
    () => af.rotate([a!, 12345], 90),
    () => af.page({ w: 300, mat: 'nope' }),
    () => af.removeToolpaths([doc.toolpaths[0]!.id, 4242]),
    () => af.remove([a!, 4242]),
    () => af.load('not a project'),
  ]
  for (const f of failing) { expect(f).toThrow(/^artforge: |invalid geometry/); expect(state()).toBe(before) }
  expect(err(() => af.move(a!, 1e308, 0))).toMatch(/invalid geometry: vector \d+ has a point that is not a finite number \(x Infinity/)
  // the history holds exactly the three calls that worked: rect, toolpath, move
  doc.undo(); expect(doc.shapes[0]!.pts[0]!.x).toBe(10)              // the move
  doc.undo(); expect(doc.toolpaths).toEqual([])                     // the toolpath
  doc.undo(); expect(doc.shapes).toEqual([])                        // the rect
  doc.undo(); expect(doc.shapes).toEqual([])                        // nothing more to undo
  doc.redo(); doc.redo(); doc.redo(); expect(state()).toBe(before)
})

test('toolpath() needs "shapes"; given but undefined, null or [] it fails, and an empty reference never means all', () => {
  const [c1] = af.circle({ x: 50, y: 50, r: 15 }), [c2] = af.circle({ x: 120, y: 50, r: 15 })
  const state = () => JSON.stringify([doc.shapes, doc.toolpaths, doc.selection])
  const o = { kind: 'pocket', tool: 'Flat Ø6 2F', depth: 5 } as const
  // absent: required, whatever is selected (an empty selection or not)
  doc.selection = []
  expect(err(() => af.toolpath(o as never))).toBe('artforge: missing required option "shapes" for toolpath().')
  af.select(c1!)
  expect(err(() => af.toolpath(o as never))).toBe('artforge: missing required option "shapes" for toolpath().')
  const before = state()
  expect(err(() => af.toolpath({ ...o, shapes: undefined } as never))).toBe('artforge: toolpath(): "shapes" was passed but is undefined: give the ids of the vectors to use, e.g. shapes: [id1, id2] (an empty reference never means all the vectors).')
  expect(err(() => af.toolpath({ ...o, shapes: null } as never))).toMatch(/"shapes" was passed but is null: /)
  expect(err(() => af.toolpath({ ...o, shapes: [] }))).toMatch(/"shapes" was passed but is an empty array: /)
  expect(state()).toBe(before)
  // explicit ids: only those vectors are machined
  const one = af.toolpath({ ...o, shapes: c2! }), both = af.toolpath({ ...o, shapes: [c1!, c2!] })
  expect(both.moves).toBeGreaterThan(one.moves)
  expect(af.moves(one.id).every(m => m.x > 90)).toBe(true)
})

test('every call that takes vector ids refuses undefined, null and [] instead of acting on every vector', () => {
  const [a] = af.rect({ x: 0, y: 0, w: 20, h: 10 }); af.circle({ x: 50, y: 50, r: 5 })
  const state = () => JSON.stringify([doc.shapes, doc.toolpaths, doc.selection])
  const calls: Record<string, (ids: unknown) => unknown> = {
    move: ids => af.move(ids as never, 5, 5), rotate: ids => af.rotate(ids as never, 90), offset: ids => af.offset(ids as never, 2),
    boolean: ids => af.boolean(ids as never, 'union'), select: ids => af.select(ids as never), remove: ids => af.remove(ids as never),
  }
  const before = state()
  for (const [fn, f] of Object.entries(calls)) for (const v of [undefined, null, ...(fn === 'select' ? [] : [[]])]) {
    expect(err(() => f(v)), `${fn}(${JSON.stringify(v)})`).toMatch(new RegExp(`^artforge: ${fn}\\(\\): "ids" was passed but is (undefined|null|an empty array): `))
    expect(state()).toBe(before)
  }
  af.select([a!]); af.select([]); expect(doc.selection).toEqual([])            // select([]) clears the selection
  // toolpath ids: called with no argument, every toolpath (documented); passed but null or [] is refused
  af.toolpath({ kind: 'profile-out', shapes: a!, tool: 'Flat Ø6 2F', depth: 3 })
  for (const v of [undefined, null, []]) expect(err(() => af.removeToolpaths(v as never))).toMatch(/^artforge: removeToolpaths\(\): "ids" was passed but is/)
  for (const v of [null, []]) expect(err(() => af.gcode('gcode_mm', v as never))).toMatch(/^artforge: gcode\(\): "ids" was passed but is/)
  expect(af.gcode('gcode_mm', undefined, { dwell: 0 })).toMatch(/^G21/)          // undefined only to reach the options: all
  af.removeToolpaths(); expect(doc.toolpaths).toEqual([])
})

test('calls that take their arguments directly say so when given an options object', () => {
  expect(err(() => af.polyline({ pts: [[0, 0], [10, 0]] } as never))).toBe('artforge: polyline() takes an array of points, e.g. polyline([[0,0],[10,0]]), not an options object.')
  expect(err(() => af.arc({ start: { x: 0, y: 0 } } as never, { x: 1, y: 0 }, { x: 0.5, y: 0.5 }))).toMatch(/^artforge: arc\(\) takes three points, e\.g\. arc\(/)
  const [a] = af.rect({ x: 0, y: 0, w: 20, h: 10 })
  expect(err(() => af.move({ ids: [a], dx: 5, dy: 0 } as never, 0, 0))).toBe('artforge: move() takes vector ids and the offsets, e.g. move([1, 2], 10, 0), not an options object.')
  const before = JSON.stringify([doc.shapes, doc.toolpaths, doc.selection])
  for (const fn of Object.keys(API_DIRECT) as (keyof typeof API_DIRECT)[]) {
    const f = af[fn] as unknown as (o: object) => unknown
    expect(err(() => f({ opts: 1 })), fn).toBe(`artforge: ${fn}() takes ${API_DIRECT[fn][0]}, e.g. ${API_DIRECT[fn][1]}, not an options object.`)
  }
  expect(JSON.stringify([doc.shapes, doc.toolpaths, doc.selection])).toBe(before)
  // a point is still a point, and cutData still takes a tool object
  expect(af.arc({ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 10, y: 5 })).toHaveLength(1)
  expect(af.cutData({ name: 'mine', diameter: 6 } as never).spindle).toBeGreaterThan(0)
  // every call of the API is either an options call (API_OPTIONS), a direct one (API_DIRECT) or takes nothing / a string / a tool
  const others = ['version', 'page', 'clear', 'shapes', 'fit', 'undo', 'redo', 'rect', 'circle', 'ellipse', 'polygon', 'star', 'materials', 'cutData', 'machine', 'toolpath', 'toolpaths', 'optimize', 'posts', 'save']
  for (const k of Object.keys(af)) expect([...Object.keys(API_DIRECT), ...others], k).toContain(k)
})
