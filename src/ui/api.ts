// Docs: docs/modules/ui/api.md
// window.artforge: a scripting API on the open document. Every mutation is one undo step and redraws the editor, so what a
// script draws is what the user sees. Units: mm, degrees, Y up, Z 0 = top of the material.
import type { Doc } from '../core/doc'
import { arcFitted, circle, ellipse, offsetVectors, polygon, polylineShape, rectangle, star, type OffsetCorner, type OffsetDir } from '../core/create'
import { parseDxf } from '../core/dxf'
import { bboxOf, booleanOp, centerOf, move, newId, rotate, type BoolOp } from '../core/ops'
import { DEFAULT_DWELL, DEFAULT_PARK_Z, parseCon, runPost } from '../core/post'
import { simulate } from '../core/sim'
import { parseSvg } from '../core/svg'
import { rampFor } from '../core/toolpath'
import { emptyReason, jobOf, makeToolpath, movesOf, originOf, pathLengths, sortOps, toRuntime } from '../core/toolpaths'
import { cutData, defaultStickout, LIBRARY, MATERIALS, materialById, type Machine } from '../core/tools'
import type { OpParams, Page, Pt, Shape, Tool, ToolpathDef } from '../core/types'
import { KINDS, MULTI } from '../core/file'
import { arg, check, direct, fail, oneOf, type Spec } from './args'
import { simPaths } from './paths-panel'
import { loadMachine, resetMachine, saveMachine } from './tool-library'
import { addPost, postFile, postNames, postTexts, removePost } from './posts'
import { version } from '../../package.json'

// ---- what each call accepts (see ui/args: 'name!' = required) ----
const POINT: Spec = { 'x!': 'num', 'y!': 'num' }
const ORIGINS = ['bl', 'br', 'tl', 'tr', 'c'] as const
const SHAPES = ['flat', 'ball', 'vbit', 'drill'] as const
const DIRS = ['climb', 'conv'] as const
const SPEC = {
  rect: { ...POINT, 'w!': 'pos', 'h!': 'pos', radius: 'nonneg', angle: 'num' },
  circle: { ...POINT, 'r!': 'pos' },
  ellipse: { ...POINT, 'w!': 'pos', 'h!': 'pos', angle: 'num' },
  polygon: { ...POINT, 'r!': 'pos', 'n!': 'int3', angle: 'num' },
  star: { ...POINT, 'r!': 'pos', 'ri!': 'pos', 'n!': 'int2', angle: 'num' },
  tool: { 'name!': 'str', 'diameter!': 'pos', spindle: 'pos', feed: 'pos', plunge: 'pos', number: 'int1', shape: SHAPES, flutes: 'int1', angle: 'pos', fluteLen: 'pos' },
  machine: { rpmMin: 'nonneg', rpmMax: 'pos', feedMax: 'pos', light: 'bool', dwell: 'nonneg', parkZ: 'nonneg' },
  gcode: { pause: 'bool', dwell: 'nonneg', parkZ: 'nonneg' },
  toolpath: {
    'kind!': KINDS, 'shapes!': 'ids', 'depth!': 'pos', 'tool!': 'any', name: 'str', material: 'str', stickout: 'pos',
    spindle: 'pos', feed: 'pos', plunge: 'pos', passDepth: 'pos', stepover: 'pos', safeZ: 'pos', multi: MULTI,
    ramp: 'nonneg', tabs: 'int0', tabWidth: 'nonneg', tabHeight: 'nonneg', overcut: 'nonneg', dir: DIRS, allowance: 'nonneg',
    finishDir: DIRS, springPass: 'bool', vAngle: 'pos', vStep: 'pos', strategy: ['z', 'xy'], xyStep: 'pos',
  },
} satisfies Record<string, Spec>
/** Calls that take their arguments directly, not an options object: what they take and an example, for the message. */
const DIRECT = {
  polyline: ['an array of points', 'polyline([[0,0],[10,0]])'],
  arc: ['three points', 'arc({x:0,y:0}, {x:20,y:0}, {x:10,y:5})'],
  move: ['vector ids and the offsets', 'move([1, 2], 10, 0)'],
  rotate: ['vector ids and an angle', 'rotate([1, 2], 90)'],
  boolean: ['vector ids and an operation', "boolean([1, 2], 'union')"],
  offset: ['vector ids and a distance', "offset([1], 3, 'out')"],
  select: ['vector ids', 'select([1, 2])'],
  remove: ['vector ids', 'remove([1, 2])'],
  svg: ['the SVG text', 'svg(text)'],
  dxf: ['the DXF text', 'dxf(text)'],
  load: ['the project text', 'load(text)'],
  tools: ['a tool shape', "tools('flat')"],
  moves: ['a toolpath id', 'moves(3)'],
  removeToolpaths: ['toolpath ids', 'removeToolpaths([3])'],
  addPost: ['a name and the .con text', "addPost('my_post', text)"],
  removePost: ['a post-processor name', "removePost('my_post')"],
  gcode: ['a post-processor name, toolpath ids and options', "gcode('gcode_mm', [3], { pause: true })"],
} as const
/** Throw when the first argument of a DIRECT call is an options object (`polyline({ pts })`). */
const direct1 = (fn: keyof typeof DIRECT, v: unknown) => direct(fn, v, DIRECT[fn][0], DIRECT[fn][1])
export const API_DIRECT = DIRECT

/** Every call's options, for the docs and the tests: name → [option, rule] in order ('!' = required). */
export const API_OPTIONS = SPEC

/** What `toolpath()` takes: the kind, the vectors (ids, required), a library tool name or a full Tool, the depth; the rest is optional. */
export type ToolpathOpts = Partial<Omit<OpParams, 'tool'>> & {
  kind: OpParams['kind']; depth: number; tool: string | Tool
  shapes: number | number[]; name?: string; material?: string; stickout?: number
  spindle?: number; feed?: number; plunge?: number
}

/** Mount `window.artforge`. `afterPage` refreshes the page inputs after `page()` / `load()`; `fit` zooms to the drawing. */
export function mountApi(doc: Doc, hooks: { afterPage: () => void; fit: () => void }) {
  /** One undo step, all or nothing (`Doc.change`): a call that fails leaves the document and its history as they were. */
  const commit = <T>(f: () => T): T => { const r = doc.change(f); doc.emit(); return r }
  const list = (ids: number[]) => ids.length > 12 ? ids.slice(0, 12).join(', ') + ', …' : ids.join(', ') || 'none'
  /** The vectors with the given ids (one id or a non-empty array), checked: each must exist; never "all" by default. */
  const byIds = (fn: string, ids: number | number[], name = 'ids') => {
    arg(fn, name, ids, 'ids')
    return (Array.isArray(ids) ? ids : [ids]).map(id => doc.shapes.find(s => s.id === id)
      ?? fail(`${fn}(): no vector with id ${id} (vectors: ${list(doc.shapes.map(s => s.id))}).`))
  }
  const idList = (fn: string, ids: number | number[]) => byIds(fn, ids).map(s => s.id)
  /** Absent (not passed at all) = every toolpath; passed but undefined, null or [] is refused like vector ids. */
  const tpIds = (fn: string, a: unknown[], at: number) => (a.length > at ? byTpIds(fn, a[at] as number | number[]) : doc.toolpaths)
  /** The toolpaths with the given ids, checked like byIds. */
  const byTpIds = (fn: string, ids: number | number[]) => {
    arg(fn, 'ids', ids, 'ids')
    return (Array.isArray(ids) ? ids : [ids]).map(id => doc.toolpaths.find(t => t.id === id)
      ?? fail(`${fn}(): no toolpath with id ${id} (toolpaths: ${list(doc.toolpaths.map(t => t.id))}).`))
  }
  const material = (fn: string, id: string | undefined) => {
    if (id === undefined) return materialById(doc.page.mat)
    arg(fn, 'material', id, 'str')
    return MATERIALS.find(m => m.id === id) ?? oneOf(fn, 'material', id, MATERIALS.map(m => m.id))
  }
  /** Replace the given vectors with `next` (same place in the list), select the result and return its ids. */
  const swap = (ids: number[], next: Shape[]) => commit(() => { doc.selection = [...ids]; doc.replaceSelected(next); return next.map(s => s.id) })
  const draw = (ss: Shape[]) => commit(() => { doc.add(ss); return ss.map(s => s.id) })
  const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v))

  /** A library tool by name (any case), or a full Tool object, checked. */
  const findTool = (fn: string, t: unknown): Tool => {
    if (typeof t !== 'string') return { spindle: 0, feed: 0, plunge: 0, ...check<Partial<Tool>>(`${fn}() "tool"`, t, SPEC.tool) } as Tool
    return { ...(LIBRARY.find(x => x.name.toLowerCase() === t.toLowerCase()) ?? oneOf(fn, 'tool', t, LIBRARY.map(x => x.name))) }
  }
  const findPost = (fn: string, name?: string) => {
    if (name !== undefined) arg(fn, 'post', name, 'str')
    return postFile(name) ?? oneOf(fn, 'post-processor', name, postNames().map(n => n.replace(/\.con$/i, '')))
  }
  const summary = (d: ToolpathDef) => {
    const m = movesOf(d)
    return { id: d.id, name: d.name, kind: d.params.kind, tool: d.params.tool.name, depth: d.params.depth, passDepth: d.params.passDepth,
      spindle: d.params.tool.spindle, feed: d.params.tool.feed, plunge: d.params.tool.plunge,
      moves: m.length, ...pathLengths(m), minutes: simulate(simPaths([d])).total }
  }

  const api = {
    version,
    /** The page (work area and material); with an argument, change it first. */
    page(p?: Partial<Page>): Page {
      if (p !== undefined) {
        check('page', p, { w: 'pos', h: 'pos', t: 'pos', mat: 'str', xy: ORIGINS, z0: ['top', 'bottom'] })
        if (p.mat !== undefined) material('page', p.mat)
        commit(() => { doc.page = { ...doc.page, ...p } }); hooks.afterPage()
      }
      return copy(doc.page)
    },
    /** Remove every vector and toolpath (undoable). */
    clear() { commit(() => { doc.shapes = []; doc.selection = []; doc.toolpaths = []; doc.tpSel = [] }) },
    shapes: (): Shape[] => copy(doc.shapes),
    /** Select the given vectors; `select([])` clears the selection. */
    select(ids: number | number[]) { direct1('select', ids); doc.selection = Array.isArray(ids) && !ids.length ? [] : idList('select', ids); doc.emit() },
    remove(ids: number | number[]) { direct1('remove', ids); const l = idList('remove', ids); commit(() => doc.remove(l)) },
    fit: () => hooks.fit(),
    undo: () => doc.undo(),
    redo: () => doc.redo(),

    // ---- drawing: each returns the ids of the new vectors ----
    rect(o: { x: number; y: number; w: number; h: number; radius?: number; angle?: number }) {
      const { x, y, w, h, radius, angle } = check<typeof o>('rect', o, SPEC.rect); return draw([rectangle({ x, y, w, h, radius, angle })])
    },
    circle(o: { x: number; y: number; r: number }) { const { x, y, r } = check<typeof o>('circle', o, SPEC.circle); return draw([circle({ x, y }, r)]) },
    ellipse(o: { x: number; y: number; w: number; h: number; angle?: number }) {
      const { x, y, w, h, angle } = check<typeof o>('ellipse', o, SPEC.ellipse); return draw([ellipse({ x, y }, w, h, angle)])
    },
    polygon(o: { x: number; y: number; r: number; n: number; angle?: number }) {
      const { x, y, r, n, angle } = check<typeof o>('polygon', o, SPEC.polygon); return draw([polygon({ x, y }, r, n, angle)])
    },
    star(o: { x: number; y: number; r: number; ri: number; n: number; angle?: number }) {
      const { x, y, r, ri, n, angle } = check<typeof o>('star', o, SPEC.star); return draw([star({ x, y }, r, ri, n, angle)])
    },
    polyline(pts: Pt[] | [number, number][], closed = false) {
      direct1('polyline', pts); arg('polyline', 'pts', pts, 'pts'); arg('polyline', 'closed', closed, 'bool')
      return draw([polylineShape(pts.map(p => (Array.isArray(p) ? { x: p[0], y: p[1] } : { x: p.x, y: p.y })), closed)])
    },
    /** Arc through three points: start, end, and a point on the arc. */
    arc(s: Pt, e: Pt, m: Pt) {
      if (s && typeof s === 'object' && !('x' in s)) direct1('arc', s)
      arg('arc', 'start', s, 'pt'); arg('arc', 'end', e, 'pt'); arg('arc', 'onArc', m, 'pt')
      const a = arcFitted(s, e, m) ?? fail('arc(): the three points are aligned.'); return draw([a.shape])
    },
    svg(text: string) { direct1('svg', text); arg('svg', 'text', text, 'str'); return draw(parseSvg(text).map(s => ({ ...s, id: newId() }))) },
    dxf(text: string) { direct1('dxf', text); arg('dxf', 'text', text, 'str'); return draw(parseDxf(text).map(s => ({ ...s, id: newId() }))) },

    // ---- editing ----
    move(ids: number | number[], dx: number, dy: number) {
      direct1('move', ids); const ss = byIds('move', ids); arg('move', 'dx', dx, 'num'); arg('move', 'dy', dy, 'num')
      return swap(ss.map(s => s.id), move(ss, dx, dy))
    },
    /** Rotate by `deg` (counter-clockwise) around `c`, default the centre of the vectors. */
    rotate(ids: number | number[], deg: number, c?: Pt) {
      direct1('rotate', ids); const ss = byIds('rotate', ids); arg('rotate', 'deg', deg, 'num'); if (c !== undefined) arg('rotate', 'c', c, 'pt')
      return swap(ss.map(s => s.id), ss.length ? rotate(ss, c ?? centerOf(bboxOf(ss)!), deg * Math.PI / 180) : [])
    },
    boolean(ids: number | number[], op: BoolOp) {
      direct1('boolean', ids); const ss = byIds('boolean', ids); arg('boolean', 'op', op, ['union', 'subtract', 'intersect', 'xor'])
      return swap(ss.map(s => s.id), booleanOp(ss, op))
    },
    /** New vectors at a distance from the given ones (the originals stay). */
    offset(ids: number | number[], dist: number, dir: OffsetDir = 'out', corner: OffsetCorner = 'round') {
      direct1('offset', ids); const ss = byIds('offset', ids); arg('offset', 'dist', dist, 'pos')
      arg('offset', 'dir', dir, ['in', 'out', 'both']); arg('offset', 'corner', corner, ['round', 'chamfer', 'sharp'])
      return draw(offsetVectors(ss, dist, dir, corner))
    },

    // ---- tools and cutting data ----
    materials: () => MATERIALS.map(m => ({ id: m.id, name: m.name })),
    tools(shape?: Tool['shape']) {
      direct1('tools', shape); if (shape !== undefined) arg('tools', 'shape', shape, SHAPES)
      return LIBRARY.filter(t => !shape || t.shape === shape).map(t => t.name)
    },
    /** Cutting data for a library tool in a material (default: the page's). */
    cutData(tool: string | Tool, mat?: string, stickout?: number) {
      const t = findTool('cutData', tool), m = material('cutData', mat)
      if (stickout !== undefined) arg('cutData', 'stickout', stickout, 'pos')
      return cutData(t, m, loadMachine(), stickout ?? defaultStickout(t.diameter))
    },
    /**
     * The machine profile used for cutting data and G-code (limits, light frame, spin-up wait, park height). With an argument
     * the given fields are merged into the stored profile (the others stay: `machine({ light: false })` turns the light preset
     * off); `machine.reset()` goes back to the defaults. Kept in this browser; the panels follow.
     */
    machine: Object.assign((m?: Partial<Machine>) => {
      if (m !== undefined) {
        const next = { ...loadMachine(), ...check<Partial<Machine>>('machine', m, SPEC.machine) }
        if (next.rpmMin > next.rpmMax) fail(`machine(): "rpmMin" (${next.rpmMin}) must not be above "rpmMax" (${next.rpmMax}).`)
        saveMachine(next)
      }
      return loadMachine()
    }, {
      reset: () => { resetMachine(); return loadMachine() },
    }),

    // ---- toolpaths ----
    /**
     * Create a toolpath. Speed, feeds, depth per pass and stepover come from the tool and the material (`cutData`, the tool
     * sticking out at least depth + 1 mm) unless given. Contours are ordered nearest first by the generator.
     */
    toolpath(o: ToolpathOpts) {
      const { kind, depth, tool, shapes, name, material: mat, stickout, spindle, feed, plunge, ...rest } = check<ToolpathOpts>('toolpath', o, SPEC.toolpath)
      if (rest.vAngle !== undefined && rest.vAngle >= 180) fail(`toolpath(): "vAngle" must be below 180, got ${rest.vAngle}.`)
      const t = findTool('toolpath', tool), src = byIds('toolpath', shapes, 'shapes'), m = material('toolpath', mat)
      if (!src.length) fail('toolpath(): no vectors to machine.')
      const c = cutData(t, m, loadMachine(), Math.max(stickout ?? defaultStickout(t.diameter), depth + 1))
      const p: OpParams = {
        stepover: c.stepover, safeZ: 5, ...rest, kind, depth, passDepth: rest.passDepth ?? Math.min(c.pass, depth),
        tool: { ...t, spindle: spindle ?? c.spindle, feed: feed ?? c.feed, plunge: plunge ?? c.plunge },
        ...(kind === 'vcarve' && rest.vAngle === undefined && t.angle ? { vAngle: t.angle } : {}),
        ...(rest.strategy === 'xy' && rest.xyStep === undefined && c.xyStep > 0 ? { xyStep: c.xyStep } : {}),
      }
      // ramp entry on by default for profiles and pockets (ramp: 0 turns it off)
      const ramp = rampFor(kind, p.passDepth, rest.ramp); if (ramp) p.ramp = ramp; else delete p.ramp
      const def = makeToolpath(src, p, name)
      if (!movesOf(def).length) fail('toolpath(): the toolpath is empty: ' + emptyReason(src, p))
      commit(() => doc.addToolpath(def))
      return summary(def)
    },
    toolpaths: () => doc.toolpaths.map(summary),
    /** The moves of one toolpath, in ArtForge coordinates. */
    moves(id: number) { direct1('moves', id); arg('moves', 'id', id, 'int0'); return copy(movesOf(byTpIds('moves', id)[0]!)) },
    /** Remove the given toolpaths; called with no argument at all, every toolpath. */
    removeToolpaths(...a: [ids?: number | number[]]) { direct1('removeToolpaths', a[0]); const l = tpIds('removeToolpaths', a, 0).map(t => t.id); commit(() => doc.removeToolpaths(l)) },
    /** Reorder all toolpaths for machining (`sortOps`: holes, areas, inside contours, outlines last; grouped by tool). */
    optimize() { commit(() => { doc.toolpaths = sortOps(doc.toolpaths) }); return doc.toolpaths.map(summary) },

    // ---- output ----
    posts: () => postNames().map(n => n.replace(/\.con$/i, '')),
    /** Import an ArtCAM post-processor (.con text) under `name`, kept in this browser; returns its name for gcode(). */
    addPost(name: string, text: string) {
      direct1('addPost', name); arg('addPost', 'name', name, 'str'); arg('addPost', 'text', text, 'str')
      if (!name.trim()) fail('addPost(): "name" must not be empty.')
      try { return addPost(name, text).name.replace(/\.con$/i, '') } catch (e) { return fail('addPost(): ' + (e as Error).message) }
    },
    /** Remove an imported post-processor; false for a bundled one (it stays), throws for an unknown name. */
    removePost(name: string) { direct1('removePost', name); arg('removePost', 'name', name, 'str'); return removePost(findPost('removePost', name)) },
    /**
     * G-code of the given toolpaths (default all, in list order) through a post-processor (name from posts()), chained in
     * one program. `pause`: stop for a manual tool change (M5, M0, M3) at every change of tool; G-code posts without a
     * tool-change block always do. `dwell`: seconds to wait after the spindle starts (default: the machine profile's, 3 s).
     * `parkZ`: park height above the surface before going home and for tool changes (default: the machine profile's, 20 mm).
     */
    gcode(...a: [post?: string, ids?: number | number[], opts?: { pause?: boolean; dwell?: number; parkZ?: number }]) {
      const [post, ids, opts = {}] = a
      direct1('gcode', post)
      // ids: absent, or undefined to reach the options (gcode(undefined, undefined, { pause: true })) = every toolpath, in
      // list order: G-code only reads the document; null or [] is refused
      const file = findPost('gcode', post), defs = a.length > 1 && ids !== undefined ? byTpIds('gcode', ids) : doc.toolpaths
      check('gcode', opts, SPEC.gcode)
      if (!defs.length) fail('gcode(): no toolpaths.')
      return runPost(parseCon(postTexts[file]!), toRuntime(defs, originOf(doc.page)), { fileName: 'job', ...jobOf(defs, doc.page, opts.parkZ ?? loadMachine().parkZ ?? DEFAULT_PARK_Z), pause: !!opts.pause, dwell: opts.dwell ?? loadMachine().dwell ?? DEFAULT_DWELL })
    },
    /** The project as .afg text, and back. */
    save: () => doc.toFileText(),
    load(text: string) {
      direct1('load', text); arg('load', 'text', text, 'str')
      try { doc.loadFileText(text) } catch (e) { fail('load(): ' + (e as Error).message) }
      hooks.afterPage(); hooks.fit()
    },
  }
  ;(window as unknown as { artforge: typeof api }).artforge = api
  return api
}
