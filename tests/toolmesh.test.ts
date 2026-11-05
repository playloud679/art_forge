// Docs: docs/modules/ui/view3d.md
import { describe, expect, it } from 'vitest'
import { toolMesh } from '../src/ui/view3d'

/** Largest radius of the mesh at heights z ≤ h. */
const rAt = (v: Float32Array, h: number) => { let r = 0; for (let i = 0; i < v.length; i += 3) if (v[i + 2]! <= h + 1e-9) r = Math.max(r, Math.hypot(v[i]!, v[i + 1]!)); return r }

describe('toolMesh', () => {
  it('flat end mill: full radius at the tip, shank 6 mm for Ø4', () => {
    const { v, fl } = toolMesh({ r: 2 })
    expect(rAt(v, 0)).toBeCloseTo(2); expect(fl).toBe(12); expect(rAt(v, 1e3)).toBeCloseTo(3)
  })
  it('V bit 90°: a cone of height r, point at the origin', () => {
    const { v, fl } = toolMesh({ r: 3, vTan: Math.tan(Math.PI / 4) })
    expect(fl).toBeCloseTo(3); expect(rAt(v, 2.99)).toBe(0); expect(rAt(v, 3)).toBeCloseTo(3)   // vertices only at the tip and the rim
  })
  it('ball nose: hemisphere, radius √(2rz − z²) above the tip', () => {
    const { v } = toolMesh({ r: 2, ball: true }, 64)
    expect(rAt(v, 0)).toBe(0); expect(rAt(v, 2)).toBeCloseTo(2)
    expect(rAt(v, 0.5)).toBeLessThanOrEqual(Math.sqrt(2 * 2 * 0.5 - 0.25) + 1e-6)
  })
  it('drill: 118° point, shank equal to the drill', () => {
    const { v } = toolMesh({ r: 2.5, drill: true })
    expect(rAt(v, 0)).toBe(0); expect(rAt(v, 2.5 / Math.tan(59 * Math.PI / 180))).toBeCloseTo(2.5); expect(rAt(v, 1e3)).toBeCloseTo(2.5)
  })
})
