// Docs: docs/modules/core/toolpath.md
import { bboxOf, newId } from './ops'
import { DEFAULT_PARK_Z } from './post'
import { area, generate } from './toolpath'
import type { Move, OpKind, OpParams, Page, Pt, Shape, Tool, Toolpath, ToolpathDef } from './types'

export const KIND_LABEL: Record<OpKind, string> = {
  'profile-out': 'Profile outside', 'profile-in': 'Profile inside', 'profile-on': 'Profile on line', pocket: 'Pocket', drill: 'Drilling', vcarve: 'V-carve',
}

export const toolName = (t: Tool) => t.name.trim() || `Cutter Ø${t.diameter}`
export const defaultName = (p: OpParams) => `[${KIND_LABEL[p.kind]}] ${toolName(p.tool)}`

export function makeToolpath(source: Shape[], params: OpParams, name?: string): ToolpathDef {
  return { id: newId(), name: name?.trim() || defaultName(params), params, source: source.map(s => ({ ...s, pts: s.pts.map(p => ({ ...p })) })), visible: true }
}

const mm = (v: number) => `${+v.toFixed(2)} mm`
const ids = (ss: Shape[]) => `${ss.length === 1 ? 'vector' : 'vectors'} ${ss.map(s => s.id).join(', ')}`

/**
 * Why a toolpath of `source` with `p` came out without moves, in words the user can act on, checked in this order:
 * vectors that are not valid geometry (fewer than 2 points, a closed one with no area), open vectors when the kind needs
 * closed ones (every kind but profile-on and drill), a tool wider than the vectors (pocket, profile-in: its diameter plus
 * twice the allowance against the smallest side of the largest vector), vectors that do not overlap (multi 'intersect'),
 * no area picked (multi 'areas'). Open or invalid vectors that were skipped are named after the main reason.
 */
export function emptyReason(source: Shape[], p: OpParams): string {
  const invalid = source.filter(s => s.pts.length < 2 || (s.closed && (s.pts.length < 3 || Math.abs(area(s.pts)) < 1e-9)))
  const valid = source.filter(s => !invalid.includes(s))
  const needClosed = p.kind !== 'profile-on' && p.kind !== 'drill'
  const open = needClosed ? valid.filter(s => !s.closed) : [], closed = valid.filter(s => !open.includes(s))
  const skipped = [
    ...(invalid.length ? [`${ids(invalid)} not valid geometry (fewer than 3 points or no area)`] : []),
    ...(open.length ? [`${ids(open)} open`] : []),
  ]
  const also = skipped.length ? ` (skipped: ${skipped.join('; ')})` : ''
  if (!valid.length) return `${ids(invalid)} ${invalid.length === 1 ? 'is' : 'are'} not valid geometry: fewer than 3 points, or a closed shape with no area.`
  if (!closed.length) return `${ids(open)} ${open.length === 1 ? 'is' : 'are'} open: ${p.kind} needs closed vectors (close ${open.length === 1 ? 'it' : 'them'}, or use profile-on).`
  if (p.multi === 'areas') return `no area picked, or the picked areas are too small for the tool (Ø${mm(p.tool.diameter)})${also}.`
  if (p.multi === 'intersect' && closed.length > 1) return `the vectors do not overlap (multi: intersect), or the tool (Ø${mm(p.tool.diameter)}) is too wide for what they share${also}.`
  if (p.kind === 'pocket' || p.kind === 'profile-in') {
    const allow = Math.max(0, p.allowance ?? 0), need = p.tool.diameter + 2 * allow
    const widest = closed.map(s => { const b = bboxOf([s])!; return { s, w: Math.min(b.x1 - b.x0, b.y1 - b.y0) } }).sort((a, b) => b.w - a.w)[0]!
    const tool = `Ø${mm(p.tool.diameter)}${allow ? ` plus ${mm(allow)} allowance per side` : ''}`
    return need > widest.w
      ? `the tool is too wide for the vectors: ${tool}, while the widest (vector ${widest.s.id}) measures ${mm(widest.w)} on its smallest side${also}.`
      : `the tool (${tool}) does not fit inside the vectors: the widest (vector ${widest.s.id}) measures ${mm(widest.w)} on its smallest side but is narrower in places${also}.`
  }
  return `no moves for these vectors with these settings${also}.`
}

// Moves are derived data: computed on demand and cached per definition object, so undo snapshots stay small.
// A definition must be replaced, never mutated, when its settings change.
const cache = new WeakMap<ToolpathDef, Move[]>()
export function movesOf(d: ToolpathDef): Move[] {
  let m = cache.get(d)
  if (!m) { m = generate(d.source, d.params).moves; cache.set(d, m) }
  return m
}

const sig = (t: Tool) => `${t.name}|${t.diameter}|${t.spindle}|${t.feed}|${t.plunge}`

/** Where the machine zero chosen in the project lies, in ArtForge coordinates (page corner or centre; Z 0 at the top or the bottom of the material). */
export function originOf(page: Page): Pt & { z: number } {
  const xy = page.xy ?? 'bl'
  return {
    x: xy === 'c' ? page.w / 2 : xy.endsWith('r') ? page.w : 0,
    y: xy === 'c' ? page.h / 2 : xy.startsWith('t') ? page.h : 0,
    z: page.z0 === 'bottom' ? -page.t : 0,
  }
}

/** Runtime toolpaths for the post-processor, in machine coordinates (moves taken relative to `origin`); identical tools share one tool number, in order of first use. */
export function toRuntime(defs: ToolpathDef[], origin = { x: 0, y: 0, z: 0 }): Toolpath[] {
  const o = origin, shift = o.x || o.y || o.z
  const nums = new Map<string, number>()
  return defs.map(d => {
    const k = sig(d.params.tool)
    if (!nums.has(k)) nums.set(k, nums.size + 1)
    return { name: d.name, tool: { ...d.params.tool, name: toolName(d.params.tool), number: nums.get(k)! }, moves: shift ? movesOf(d).map(m => ({ ...m, x: m.x - o.x, y: m.y - o.y, z: m.z - o.z })) : movesOf(d) }
  })
}

/**
 * Size of the work area covered by the given toolpaths; material height = the page thickness when given, else the deepest
 * cut; safe Z and the park height (`park` mm above the surface, at least safe Z) in machine coordinates.
 */
export function jobOf(defs: ToolpathDef[], page?: Page, park = DEFAULT_PARK_Z) {
  const b = bboxOf(defs.flatMap(d => d.source)), z = page ? originOf(page).z : 0, safe = defs[0]?.params.safeZ ?? 5
  return { xSize: b ? b.x1 - b.x0 : 0, ySize: b ? b.y1 - b.y0 : 0, zMaterial: page ? page.t : Math.max(0, ...defs.map(d => d.params.depth)), safeZ: safe - z, parkZ: Math.max(park, safe) - z }
}

/** Cutting (feed + plunge) and rapid travel in mm along a list of moves. */
export function pathLengths(m: Move[]): { cut: number; rapid: number } {
  let cut = 0, rapid = 0
  for (let i = 1; i < m.length; i++) {
    const a = m[i - 1]!, b = m[i]!, d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
    if (b.kind === 'rapid') rapid += d; else cut += d
  }
  return { cut, rapid }
}

/** Machining phase of a kind: holes first, then areas and engraving, inside contours, and the outlines that free the parts last. */
const PHASE: Record<OpKind, number> = { drill: 0, pocket: 1, vcarve: 1, 'profile-on': 2, 'profile-in': 2, 'profile-out': 3 }

/**
 * A safe machining order with few tool changes: by phase (PHASE), and within a phase grouped by tool, starting with the tool
 * already in the spindle when the previous phase used it; otherwise the list order is kept (stable).
 */
export function sortOps(defs: ToolpathDef[]): ToolpathDef[] {
  const out: ToolpathDef[] = []
  for (const ph of [...new Set(defs.map(d => PHASE[d.params.kind]))].sort((a, b) => a - b)) {
    const groups = new Map<string, ToolpathDef[]>()
    for (const d of defs) if (PHASE[d.params.kind] === ph) { const k = sig(d.params.tool); groups.set(k, [...(groups.get(k) ?? []), d]) }
    const cur = out.length ? sig(out[out.length - 1]!.params.tool) : ''
    const keys = [...groups.keys()].sort((a, b) => +(b === cur) - +(a === cur))
    for (const k of keys) out.push(...groups.get(k)!)
  }
  return out
}
