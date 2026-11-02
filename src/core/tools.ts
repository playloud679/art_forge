// Docs: docs/modules/core/tools.md
// Built-in tool library (by shape) and cutting data computed from the material: spindle speed from the cutting speed,
// feed from chip load × flutes × speed, plunge and depth per pass as fractions — starting values, within the machine's limits.
import type { Tool, ToolShape } from './types'

export interface Material {
  id: string
  name: string
  /** Cutting speed, m/min. */
  vc: number
  /** Chip load per tooth for a Ø6 tool, mm; other diameters scale with (D / 6)^1.3, as in the makers' chip load charts (e.g. MDF: ≈0.25 at Ø6.35, ≈0.1 at Ø3.175, ≈0.04 at Ø1.6). */
  fz6: number
  /** Depth per pass as a fraction of the diameter. */
  ap: number
  /** Plunge feed as a fraction of the cutting feed. */
  plunge: number
  /** Specific cutting force, N/mm² (force per mm² of chip section): drives the deflection estimate. */
  kc: number
}

/** Typical router values (carbide tools); the order is the one shown to the user. */
export const MATERIALS: Material[] = [
  { id: 'softwood', name: 'Legno tenero (abete, pino)', vc: 400, fz6: 0.25, ap: 1, plunge: 0.3, kc: 20 },
  { id: 'hardwood', name: 'Legno duro (rovere, faggio, noce)', vc: 350, fz6: 0.2, ap: 0.5, plunge: 0.3, kc: 40 },
  { id: 'mdf', name: 'MDF', vc: 400, fz6: 0.28, ap: 1, plunge: 0.3, kc: 35 },
  { id: 'plywood', name: 'Compensato / multistrato', vc: 350, fz6: 0.22, ap: 0.75, plunge: 0.3, kc: 35 },
  { id: 'acrylic', name: 'Acrilico (PMMA, plexiglas)', vc: 250, fz6: 0.15, ap: 0.5, plunge: 0.3, kc: 80 },
  { id: 'pc', name: 'Policarbonato', vc: 250, fz6: 0.15, ap: 0.5, plunge: 0.3, kc: 90 },
  { id: 'pvc', name: 'PVC espanso (Forex)', vc: 300, fz6: 0.2, ap: 1, plunge: 0.3, kc: 30 },
  { id: 'hdpe', name: 'HDPE / POM', vc: 300, fz6: 0.2, ap: 0.75, plunge: 0.3, kc: 50 },
  { id: 'dibond', name: 'Composito alluminio (Dibond)', vc: 300, fz6: 0.1, ap: 0.5, plunge: 0.25, kc: 300 },
  { id: 'fr4', name: 'FR4 / PCB (vetronite)', vc: 150, fz6: 0.05, ap: 0.3, plunge: 0.2, kc: 250 },
  { id: 'alu', name: 'Alluminio', vc: 200, fz6: 0.05, ap: 0.2, plunge: 0.2, kc: 700 },
  { id: 'brass', name: 'Ottone', vc: 150, fz6: 0.04, ap: 0.15, plunge: 0.2, kc: 1000 },
  { id: 'foam', name: 'Schiuma (polistirene, PU)', vc: 500, fz6: 0.4, ap: 2, plunge: 0.5, kc: 5 },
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

/** `deflection`: estimated sideways bend of the tool in mm; `limited`: depth or feed were reduced to keep it small. */
export interface CutData { spindle: number; feed: number; plunge: number; pass: number; stepover: number; deflection: number; limited: boolean }

/** Typical cutting length of flat and ball cutters as a multiple of the diameter: deeper cuts need a longer, bendier tool. */
export const REACH = 3

/** Bend allowed before the depth per pass and then the feed are reduced, mm. */
export const DEFLECTION_MAX = 0.02
/** Young's modulus of carbide, N/mm². */
const E_CARBIDE = 600_000

const round = (v: number, step: number) => Math.max(step, +(Math.round(v / step) * step).toFixed(6))

/** How far the tool sticks out of the collet when the user does not say: three diameters, at least 5 mm. */
export const defaultStickout = (D: number) => Math.max(5, 3 * D)

/**
 * Sideways bend of a cutter as a cantilever: δ = F·L³ / (3·E·I), F = kc · ap · fz (the chip section of one tooth),
 * I = π·(0.8·D)⁴ / 64 (the fluted core is about 80 % of the diameter), L = stickout. Doubling the diameter makes it 16× stiffer.
 */
export function deflection(D: number, stickout: number, kc: number, ap: number, fz: number): number {
  const I = (Math.PI * Math.pow(0.8 * D, 4)) / 64
  return (kc * ap * fz * Math.pow(stickout, 3)) / (3 * E_CARBIDE * I)
}

/**
 * Starting cutting data for a tool in a material:
 * n = vc·1000 / (π·D) within the spindle range; feed = n · flutes · fz, fz = fz6 · (D / 6)^1.3; plunge and depth per pass
 * as the material's fractions (at most half the diameter below Ø3). V bits cut mostly near the tip, so speed and chip load use half their diameter; drills use
 * half the cutting speed and a feed per revolution of 0.1·fz6·D, plunging at that feed with pecks one diameter deep.
 * Then, for cutters that cut sideways (not drills), the bend is kept within DEFLECTION_MAX: first the depth per pass comes
 * down (to 0.1·D at least), then the chip load (to 30 % of its value at least: thinner chips rub instead of cutting).
 * Feeds are capped by the machine; values are rounded (speed to 100 rpm, feeds to 10 mm/min, depth to 0.1 mm, or 0.05 mm
 * below 1 mm).
 */
export function cutData(t: Tool, m: Material, mc: Machine = DEFAULT_MACHINE, stickout?: number): CutData {
  const shape = t.shape ?? 'flat', D = t.diameter, z = t.flutes ?? 2
  const dEff = shape === 'vbit' ? D / 2 : D
  const vc = shape === 'drill' ? m.vc / 2 : m.vc
  const n = Math.min(mc.rpmMax, Math.max(mc.rpmMin, (vc * 1000) / (Math.PI * dEff)))
  const L = stickout ?? defaultStickout(D)
  if (shape === 'drill') {
    const feed = Math.min(mc.feedMax, n * 0.1 * m.fz6 * D)
    return { spindle: round(n, 100), feed: round(feed, 10), plunge: round(feed, 10), pass: round(D, 0.1), stepover: 0.4, deflection: 0, limited: false }
  }
  let fz = m.fz6 * Math.pow(dEff / 6, 1.3)
  fz = Math.min(fz, mc.feedMax / (n * z))                          // what the machine can feed
  // small cutters (under 3 mm) break easily: never deeper than half their diameter per pass
  let ap = D * (D < 3 ? Math.min(m.ap, 0.5) : m.ap), limited = false
  const bend = () => deflection(D, L, m.kc, ap, fz)   // a V bit bends as its whole body, not its tip
  if (bend() > DEFLECTION_MAX) {
    limited = true
    ap = Math.max(0.1 * D, ap * DEFLECTION_MAX / bend())
    if (bend() > DEFLECTION_MAX) fz = Math.max(0.3 * fz, fz * DEFLECTION_MAX / bend())
  }
  const feed = n * z * fz
  return {
    spindle: round(n, 100), feed: round(feed, 10), plunge: round(feed * m.plunge, 10),
    pass: ap < 1 ? round(ap, 0.05) : round(ap, 0.1), stepover: shape === 'ball' ? 0.15 : 0.4,
    deflection: bend(), limited,
  }
}
