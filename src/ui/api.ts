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
import { jobOf, makeToolpath, movesOf, originOf, pathLengths, sortOps, toRuntime } from '../core/toolpaths'
import { cutData, defaultStickout, LIBRARY, MATERIALS, materialById, type Machine } from '../core/tools'
import type { OpParams, Page, Pt, Shape, Tool, ToolpathDef } from '../core/types'
import { simPaths } from './paths-panel'
import { loadMachine, resetMachine, saveMachine } from './tool-library'
import { addPost, postFile, postNames, postTexts, removePost } from './posts'
import { version } from '../../package.json'

/** What `toolpath()` takes: the kind, the vectors (ids, default all), a library tool name or a full Tool, the depth; the rest is optional. */
export type ToolpathOpts = Partial<Omit<OpParams, 'tool'>> & {
  kind: OpParams['kind']; depth: number; tool: string | Tool
  shapes?: number[]; name?: string; material?: string; stickout?: number
  spindle?: number; feed?: number; plunge?: number
}

/** Mount `window.artforge`. `afterPage` refreshes the page inputs after `page()` / `load()`; `fit` zooms to the drawing. */
export function mountApi(doc: Doc, hooks: { afterPage: () => void; fit: () => void }) {
  const commit = <T>(f: () => T): T => { doc.checkpoint(); const r = f(); doc.emit(); return r }
  const fail = (m: string): never => { throw new Error('artforge: ' + m) }
  const byIds = (ids?: number[]) => {
    if (!ids) return doc.shapes
    const out = ids.map(id => doc.shapes.find(s => s.id === id) ?? fail(`no vector with id ${id}`))
    return out
  }
  /** Replace the given vectors with `next` (same place in the list), select the result and return its ids. */
  const swap = (ids: number[], next: Shape[]) => commit(() => { doc.selection = [...ids]; doc.replaceSelected(next); return next.map(s => s.id) })
  const draw = (ss: Shape[]) => commit(() => { doc.add(ss); return ss.map(s => s.id) })
  const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v))

  const findTool = (t: string | Tool): Tool => typeof t !== 'string' ? { ...t }
    : { ...(LIBRARY.find(x => x.name.toLowerCase() === t.toLowerCase()) ?? fail(`unknown tool "${t}" (see tools())`)) }
  const findPost = (name?: string) => postFile(name) ?? fail(`unknown post-processor "${name}" (see posts())`)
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
      if (p) {
        if (p.mat !== undefined && !MATERIALS.some(m => m.id === p.mat)) fail(`unknown material "${p.mat}" (see materials())`)
        commit(() => { doc.page = { ...doc.page, ...p } }); hooks.afterPage()
      }
      return copy(doc.page)
    },
    /** Remove every vector and toolpath (undoable). */
    clear() { commit(() => { doc.shapes = []; doc.selection = []; doc.toolpaths = []; doc.tpSel = [] }) },
    shapes: (): Shape[] => copy(doc.shapes),
    select(ids: number[]) { byIds(ids); doc.selection = [...ids]; doc.emit() },
    remove(ids: number[]) { byIds(ids); commit(() => doc.remove(ids)) },
    fit: () => hooks.fit(),
    undo: () => doc.undo(),
    redo: () => doc.redo(),

    // ---- drawing: each returns the ids of the new vectors ----
    rect: (o: { x: number; y: number; w: number; h: number; radius?: number; angle?: number }) => draw([rectangle(o)]),
    circle: (o: { x: number; y: number; r: number }) => draw([circle({ x: o.x, y: o.y }, o.r)]),
    ellipse: (o: { x: number; y: number; w: number; h: number; angle?: number }) => draw([ellipse({ x: o.x, y: o.y }, o.w, o.h, o.angle)]),
    polygon: (o: { x: number; y: number; r: number; n: number; angle?: number }) => draw([polygon({ x: o.x, y: o.y }, o.r, o.n, o.angle)]),
    star: (o: { x: number; y: number; r: number; ri: number; n: number; angle?: number }) => draw([star({ x: o.x, y: o.y }, o.r, o.ri, o.n, o.angle)]),
    polyline: (pts: Pt[] | [number, number][], closed = false) => draw([polylineShape(pts.map(p => (Array.isArray(p) ? { x: p[0], y: p[1] } : p)), closed)]),
    /** Arc through three points: start, end, and a point on the arc. */
    arc(s: Pt, e: Pt, m: Pt) { const a = arcFitted(s, e, m) ?? fail('the three points are aligned'); return draw([a.shape]) },
    svg: (text: string) => draw(parseSvg(text).map(s => ({ ...s, id: newId() }))),
    dxf: (text: string) => draw(parseDxf(text).map(s => ({ ...s, id: newId() }))),

    // ---- editing ----
    move: (ids: number[], dx: number, dy: number) => swap(ids, move(byIds(ids), dx, dy)),
    /** Rotate by `deg` (counter-clockwise) around `c`, default the centre of the vectors. */
    rotate(ids: number[], deg: number, c?: Pt) { const ss = byIds(ids); return swap(ids, rotate(ss, c ?? centerOf(bboxOf(ss)!), deg * Math.PI / 180)) },
    boolean: (ids: number[], op: BoolOp) => swap(ids, booleanOp(byIds(ids), op)),
    /** New vectors at a distance from the given ones (the originals stay). */
    offset: (ids: number[], dist: number, dir: OffsetDir = 'out', corner: OffsetCorner = 'round') => draw(offsetVectors(byIds(ids), dist, dir, corner)),

    // ---- tools and cutting data ----
    materials: () => MATERIALS.map(m => ({ id: m.id, name: m.name })),
    tools: (shape?: Tool['shape']) => LIBRARY.filter(t => !shape || t.shape === shape).map(t => t.name),
    /** Cutting data for a library tool in a material (default: the page's). */
    cutData: (tool: string | Tool, material?: string, stickout?: number) => { const t = findTool(tool); return cutData(t, materialById(material ?? doc.page.mat), loadMachine(), stickout ?? defaultStickout(t.diameter)) },
    /**
     * The machine profile used for cutting data and G-code (limits, light frame, spin-up wait, park height). With an argument
     * the given fields are merged into the stored profile (the others stay: `machine({ light: false })` turns the light preset
     * off); `machine.reset()` goes back to the defaults. Kept in this browser; the panels follow.
     */
    machine: Object.assign((m?: Partial<Machine>) => { if (m) saveMachine({ ...loadMachine(), ...m }); return loadMachine() }, {
      reset: () => { resetMachine(); return loadMachine() },
    }),

    // ---- toolpaths ----
    /**
     * Create a toolpath. Speed, feeds, depth per pass and stepover come from the tool and the material (`cutData`, the tool
     * sticking out at least depth + 1 mm) unless given. Contours are ordered nearest first by the generator.
     */
    toolpath(o: ToolpathOpts) {
      const { kind, depth, tool, shapes, name, material, stickout, spindle, feed, plunge, ...rest } = o
      if (!(depth > 0)) fail('depth must be > 0')
      const t = findTool(tool), src = byIds(shapes)
      if (!src.length) fail('no vectors to machine')
      const c = cutData(t, materialById(material ?? doc.page.mat), loadMachine(), Math.max(stickout ?? defaultStickout(t.diameter), depth + 1))
      const p: OpParams = {
        stepover: c.stepover, safeZ: 5, ...rest, kind, depth, passDepth: rest.passDepth ?? Math.min(c.pass, depth),
        tool: { ...t, spindle: spindle ?? c.spindle, feed: feed ?? c.feed, plunge: plunge ?? c.plunge },
        ...(kind === 'vcarve' && rest.vAngle === undefined && t.angle ? { vAngle: t.angle } : {}),
        ...(rest.strategy === 'xy' && rest.xyStep === undefined && c.xyStep > 0 ? { xyStep: c.xyStep } : {}),
      }
      // ramp entry on by default for profiles and pockets (ramp: 0 turns it off)
      const ramp = rampFor(kind, p.passDepth, rest.ramp); if (ramp) p.ramp = ramp; else delete p.ramp
      const def = makeToolpath(src, p, name)
      if (!movesOf(def).length) fail('the toolpath is empty: open vectors, or the tool is too wide')
      commit(() => doc.addToolpath(def))
      return summary(def)
    },
    toolpaths: () => doc.toolpaths.map(summary),
    /** The moves of one toolpath, in ArtForge coordinates. */
    moves: (id: number) => copy(movesOf(doc.toolpaths.find(t => t.id === id) ?? fail(`no toolpath with id ${id}`))),
    removeToolpaths(ids?: number[]) { commit(() => doc.removeToolpaths(ids ?? doc.toolpaths.map(t => t.id))) },
    /** Reorder all toolpaths for machining (`sortOps`: holes, areas, inside contours, outlines last; grouped by tool). */
    optimize() { commit(() => { doc.toolpaths = sortOps(doc.toolpaths) }); return doc.toolpaths.map(summary) },

    // ---- output ----
    posts: () => postNames().map(n => n.replace(/\.con$/i, '')),
    /** Import an ArtCAM post-processor (.con text) under `name`, kept in this browser; returns its name for gcode(). */
    addPost(name: string, text: string) { try { return addPost(name, text).name.replace(/\.con$/i, '') } catch (e) { return fail((e as Error).message) } },
    /** Remove an imported post-processor; false for a bundled one (it stays), throws for an unknown name. */
    removePost: (name: string) => removePost(findPost(name)),
    /**
     * G-code of the given toolpaths (default all, in list order) through a post-processor (name from posts()), chained in
     * one program. `pause`: stop for a manual tool change (M5, M0, M3) at every change of tool; G-code posts without a
     * tool-change block always do. `dwell`: seconds to wait after the spindle starts (default: the machine profile's, 3 s).
     * `parkZ`: park height above the surface before going home and for tool changes (default: the machine profile's, 20 mm).
     */
    gcode(post?: string, ids?: number[], opts: { pause?: boolean; dwell?: number; parkZ?: number } = {}) {
      const defs = ids ? doc.toolpaths.filter(t => ids.includes(t.id)) : doc.toolpaths
      if (!defs.length) fail('no toolpaths')
      return runPost(parseCon(postTexts[findPost(post)]!), toRuntime(defs, originOf(doc.page)), { fileName: 'job', ...jobOf(defs, doc.page, opts.parkZ ?? loadMachine().parkZ ?? DEFAULT_PARK_Z), pause: !!opts.pause, dwell: opts.dwell ?? loadMachine().dwell ?? DEFAULT_DWELL })
    },
    /** The project as .afg text, and back. */
    save: () => doc.toFileText(),
    load(text: string) { doc.loadFileText(text); hooks.afterPage(); hooks.fit() },
  }
  ;(window as unknown as { artforge: typeof api }).artforge = api
  return api
}
