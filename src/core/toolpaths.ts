// Docs: docs/modules/core/toolpath.md
import { bboxOf, newId } from './ops'
import { generate } from './toolpath'
import type { Move, OpKind, OpParams, Shape, Tool, Toolpath, ToolpathDef } from './types'

export const KIND_LABEL: Record<OpKind, string> = {
  'profile-out': 'Profilo esterno', 'profile-in': 'Profilo interno', 'profile-on': 'Profilo sulla linea', pocket: 'Tasca', drill: 'Foratura',
}

export const toolName = (t: Tool) => t.name.trim() || `Fresa Ø${t.diameter}`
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

/** Runtime toolpaths for the post-processor; identical tools share one tool number, in order of first use. */
export function toRuntime(defs: ToolpathDef[]): Toolpath[] {
  const nums = new Map<string, number>()
  return defs.map(d => {
    const k = sig(d.params.tool)
    if (!nums.has(k)) nums.set(k, nums.size + 1)
    return { name: d.name, tool: { ...d.params.tool, name: toolName(d.params.tool), number: nums.get(k)! }, moves: movesOf(d) }
  })
}

/** Size of the work area covered by the given toolpaths; material height = the thickness when given, else the deepest cut. */
export function jobOf(defs: ToolpathDef[], thickness = 0) {
  const b = bboxOf(defs.flatMap(d => d.source))
  return { xSize: b ? b.x1 - b.x0 : 0, ySize: b ? b.y1 - b.y0 : 0, zMaterial: thickness > 0 ? thickness : Math.max(0, ...defs.map(d => d.params.depth)), safeZ: defs[0]?.params.safeZ ?? 5 }
}
