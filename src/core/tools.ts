// Docs: docs/modules/core/tools.md
// Built-in tool library (by shape) and cutting data computed from the material: spindle speed from the cutting speed,
// feed from chip load × flutes × speed, plunge and depth per pass as fractions — starting values, within the machine's limits.
import type { Tool, ToolShape } from './types'

export interface Material {
  id: string
  name: string
  /** Cutting speed, m/min. */
  vc: number
  /** Chip load per tooth for a Ø6 tool, mm; other diameters scale with (D / 6)^0.8. */
  fz6: number
  /** Depth per pass as a fraction of the diameter. */
  ap: number
  /** Plunge feed as a fraction of the cutting feed. */
  plunge: number
}

/** Typical router values (carbide tools); the order is the one shown to the user. */
export const MATERIALS: Material[] = [
  { id: 'softwood', name: 'Legno tenero (abete, pino)', vc: 400, fz6: 0.25, ap: 1, plunge: 0.3 },
  { id: 'hardwood', name: 'Legno duro (rovere, faggio, noce)', vc: 350, fz6: 0.2, ap: 0.5, plunge: 0.3 },
  { id: 'mdf', name: 'MDF', vc: 400, fz6: 0.28, ap: 1, plunge: 0.3 },
  { id: 'plywood', name: 'Compensato / multistrato', vc: 350, fz6: 0.22, ap: 0.75, plunge: 0.3 },
  { id: 'acrylic', name: 'Acrilico (PMMA, plexiglas)', vc: 250, fz6: 0.15, ap: 0.5, plunge: 0.3 },
  { id: 'pc', name: 'Policarbonato', vc: 250, fz6: 0.15, ap: 0.5, plunge: 0.3 },
  { id: 'pvc', name: 'PVC espanso (Forex)', vc: 300, fz6: 0.2, ap: 1, plunge: 0.3 },
  { id: 'hdpe', name: 'HDPE / POM', vc: 300, fz6: 0.2, ap: 0.75, plunge: 0.3 },
  { id: 'dibond', name: 'Composito alluminio (Dibond)', vc: 300, fz6: 0.1, ap: 0.5, plunge: 0.25 },
  { id: 'alu', name: 'Alluminio', vc: 200, fz6: 0.05, ap: 0.2, plunge: 0.2 },
  { id: 'brass', name: 'Ottone', vc: 150, fz6: 0.04, ap: 0.15, plunge: 0.2 },
  { id: 'foam', name: 'Schiuma (polistirene, PU)', vc: 500, fz6: 0.4, ap: 2, plunge: 0.5 },
]
export const materialById = (id: string | undefined) => MATERIALS.find(m => m.id === id) ?? MATERIALS[0]!

export const SHAPE_LABEL: Record<ToolShape, string> = { flat: 'Piana', ball: 'Sferica', vbit: 'A V', drill: 'Punta' }

/** The library: every shape with the common sizes (diameter, flutes; V bits also the angle). */
export const LIBRARY: Tool[] = [
  ...[1, 1.5, 2, 3, 3.175, 4, 5, 6, 6.35, 8].map(d => mkTool('flat', d, 2)),
  ...[10, 12].map(d => mkTool('flat', d, 3)),
  ...[3, 4, 6, 8].map(d => mkTool('flat', d, 1)),                     // single flute: plastics and aluminium
  ...[1, 2, 3, 4, 6, 8, 10, 12].map(d => mkTool('ball', d, 2)),
  ...([[20, 3.175], [30, 6], [45, 6], [60, 6], [60, 12], [90, 6], [90, 12], [90, 25], [120, 12]] as const).map(([a, d]) => mkTool('vbit', d, 2, a)),
  ...[1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10].map(d => mkTool('drill', d, 2)),
]

function mkTool(shape: ToolShape, diameter: number, flutes: number, angle?: number): Tool {
  const name = shape === 'vbit' ? `A V ${angle}° Ø${diameter}` : `${SHAPE_LABEL[shape]} Ø${diameter} ${flutes}T`
  return { name, shape, diameter, flutes, ...(angle ? { angle } : {}), spindle: 0, feed: 0, plunge: 0 }
}

/** What the spindle and the machine allow. */
export interface Machine { rpmMin: number; rpmMax: number; feedMax: number }
export const DEFAULT_MACHINE: Machine = { rpmMin: 8000, rpmMax: 24000, feedMax: 6000 }

export interface CutData { spindle: number; feed: number; plunge: number; pass: number; stepover: number }

const round = (v: number, step: number) => Math.max(step, +(Math.round(v / step) * step).toFixed(6))

/**
 * Starting cutting data for a tool in a material:
 * n = vc·1000 / (π·D) within the spindle range; feed = n · flutes · fz, fz = fz6 · (D / 6)^0.8; plunge and depth per pass
 * as the material's fractions. V bits cut mostly near the tip, so speed and chip load use half their diameter; drills use
 * half the cutting speed and a feed per revolution of 0.1·fz6·D, plunging at that feed with pecks one diameter deep.
 * Feeds are capped by the machine; values are rounded (speed to 100 rpm, feeds to 10 mm/min, depth to 0.1 mm).
 */
export function cutData(t: Tool, m: Material, mc: Machine = DEFAULT_MACHINE): CutData {
  const shape = t.shape ?? 'flat', D = t.diameter, z = t.flutes ?? 2
  const dEff = shape === 'vbit' ? D / 2 : D
  const vc = shape === 'drill' ? m.vc / 2 : m.vc
  const n = Math.min(mc.rpmMax, Math.max(mc.rpmMin, (vc * 1000) / (Math.PI * dEff)))
  const feed = Math.min(mc.feedMax, shape === 'drill' ? n * 0.1 * m.fz6 * D : n * z * m.fz6 * Math.pow(dEff / 6, 0.8))
  const plunge = shape === 'drill' ? feed : feed * m.plunge
  return {
    spindle: round(n, 100), feed: round(feed, 10), plunge: round(plunge, 10),
    pass: shape === 'drill' ? round(D, 0.1) : round(D * m.ap, 0.1),
    stepover: shape === 'ball' ? 0.15 : 0.4,
  }
}
