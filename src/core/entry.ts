// Docs: docs/modules/core/entry.md
import type { Pt } from './types'

const DEG = Math.PI / 180
const clean = (v: number) => +v.toFixed(9) + 0   // + 0 turns -0 into 0

/** Round to a step (0.1 mm by default in the editor); step <= 0 leaves the value untouched. */
export const roundStep = (v: number, step: number) => (step > 0 ? +(Math.round(v / step) * step).toFixed(6) : v)

export interface PolarOpts {
  /** Soft-snap to 0/90/180/270° only while the mouse is within `tolDeg` of an axis; farther away the direction is free. */
  snapAngle: boolean
  tolDeg?: number
  lockLen?: number
  /** Degrees, counter-clockwise from +X. */
  lockAng?: number
  /**
   * Round the segment's own measures instead of its end coordinates: the length to a multiple of `lenStep` (mm) and the angle
   * to a multiple of `angStep` (degrees). Oblique segments then come out with neat lengths like 36.1 instead of 36.056.
   */
  lenStep?: number
  angStep?: number
}
export interface PolarResult { p: Pt; len: number; angDeg: number; axis: 'h' | 'v' | null }

/** Point at a length and angle from `base`, following the mouse except for what the user has typed. */
export function polarTarget(base: Pt, mouse: Pt, o: PolarOpts): PolarResult {
  const dx = mouse.x - base.x, dy = mouse.y - base.y
  let len = Math.hypot(dx, dy), th = Math.atan2(dy, dx), axis: 'h' | 'v' | null = null
  if (o.lockAng !== undefined) {
    th = o.lockAng * DEG
    if (o.lockLen === undefined) len = Math.max(0, dx * Math.cos(th) + dy * Math.sin(th))   // length follows the mouse along the locked direction
  } else {
    if (o.snapAngle && len > 0) {
      const k = Math.round(th / (Math.PI / 2)), near = k * (Math.PI / 2)
      if (Math.abs(th - near) <= (o.tolDeg ?? 4) * DEG) { th = near; axis = Math.abs(k) % 2 === 0 ? 'h' : 'v' }
    }
    if (!axis && o.angStep && len > 0) {
      th = Math.round(th / (o.angStep * DEG)) * o.angStep * DEG
      const k = Math.round(th / (Math.PI / 2))
      if (Math.abs(th - k * (Math.PI / 2)) < 1e-9) { th = k * (Math.PI / 2); axis = Math.abs(k) % 2 === 0 ? 'h' : 'v' }   // a rounded angle can land on an axis
    }
  }
  if (o.lockLen !== undefined) len = o.lockLen
  else if (o.lenStep) len = roundStep(len, o.lenStep)
  const keepMouse = axis && o.lockLen === undefined && !o.lenStep       // without length rounding an axis-aligned point keeps the mouse coordinate
  let p: Pt
  if (keepMouse) p = axis === 'h' ? { x: mouse.x, y: base.y } : { x: base.x, y: mouse.y }   // keeps the mouse coordinate's rounding
  else p = { x: clean(base.x + len * Math.cos(th)), y: clean(base.y + len * Math.sin(th)) }
  if (keepMouse) len = axis === 'h' ? Math.abs(p.x - base.x) : Math.abs(p.y - base.y)
  const a = len > 0 ? Math.atan2(p.y - base.y, p.x - base.x) : th
  return { p, len, angDeg: clean((((a / DEG) % 360) + 360) % 360), axis }
}

/** Second corner of a box from the first one: two independent lengths, each overridable by typing. */
export function boxTarget(a: Pt, mouse: Pt, w?: number, h?: number, square = false): Pt {
  let dx = mouse.x - a.x, dy = mouse.y - a.y
  if (square && w === undefined && h === undefined) { const s = Math.max(Math.abs(dx), Math.abs(dy)); dx = (dx < 0 ? -1 : 1) * s; dy = (dy < 0 ? -1 : 1) * s }
  return { x: w !== undefined ? a.x + (dx < 0 ? -1 : 1) * w : a.x + dx, y: h !== undefined ? a.y + (dy < 0 ? -1 : 1) * h : a.y + dy }
}

/**
 * Center rectangle (Fusion): the first point is the centre, the mouse sets one corner and the box is symmetric around the centre.
 * Typed width/height are the full sizes, so the offset from the centre is half of them.
 */
export function centerBox(c: Pt, mouse: Pt, w?: number, h?: number, square = false): { corner: Pt; hx: number; hy: number } {
  const corner = boxTarget(c, mouse, w !== undefined ? w / 2 : undefined, h !== undefined ? h / 2 : undefined, square)
  return { corner, hx: Math.abs(corner.x - c.x), hy: Math.abs(corner.y - c.y) }
}
