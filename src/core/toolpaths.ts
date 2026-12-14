// Docs: docs/modules/core/toolpath.md
import { bboxOf, newId } from './ops'
import { DEFAULT_PARK_Z } from './post'
import { generate } from './toolpath'
import type { Move, OpKind, OpParams, Page, Pt, Shape, Tool, Toolpath, ToolpathDef } from './types'

export const KIND_LABEL: Record<OpKind, string> = {
  'profile-out': 'Profile outside', 'profile-in': 'Profile inside', 'profile-on': 'Profile on line', pocket: 'Pocket', drill: 'Drilling', vcarve: 'V-carve',
}

export const toolName = (t: Tool) => t.name.trim() || `Cutter Ø${t.diameter}`
export const defaultName = (p: OpParams) => `[${KIND_LABEL[p.kind]}] ${toolName(p.tool)}`

export function makeToolpath(source: Shape[], params: OpParams, name?: string): ToolpathDef {
  return { id: newId(), name: name?.trim() || defaultName(params), params, source: source.map(s => ({ ...s, pts: s.pts.map(p => ({ ...p })) })), visible: true }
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
