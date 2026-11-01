import { expect, test } from 'vitest'
import { boxTarget, centerBox, polarTarget, roundStep } from '../src/core/entry'

const O = { x: 0, y: 0 }

test('0.1 mm step rounding, free of float noise', () => {
  expect(roundStep(0.30000000000000004, 0.1)).toBe(0.3)
  expect(roundStep(12.346, 0.1)).toBe(12.3)
  expect(roundStep(12.346, 0)).toBe(12.346)
})

test('soft angle snap catches near an axis and lets go farther away', () => {
  const near = polarTarget(O, { x: 10, y: 0.3 }, { snapAngle: true })   // ~1.7° above horizontal
  expect(near.axis).toBe('h'); expect(near.p).toEqual({ x: 10, y: 0 }); expect(near.angDeg).toBe(0)
  const far = polarTarget(O, { x: 10, y: 2 }, { snapAngle: true })      // ~11° — free
  expect(far.axis).toBeNull(); expect(far.p).toEqual({ x: 10, y: 2 })
  expect(polarTarget(O, { x: 0.2, y: 10 }, { snapAngle: true })).toMatchObject({ axis: 'v', p: { x: 0, y: 10 }, angDeg: 90 })
  expect(polarTarget(O, { x: -10, y: -0.2 }, { snapAngle: true })).toMatchObject({ axis: 'h', p: { x: -10, y: 0 }, angDeg: 180 })
  expect(polarTarget(O, { x: 0.1, y: -10 }, { snapAngle: true })).toMatchObject({ axis: 'v', angDeg: 270 })
})

test('snap can be switched off', () => expect(polarTarget(O, { x: 10, y: 0.3 }, { snapAngle: false }).axis).toBeNull())

test('typed length keeps the mouse direction, typed angle keeps the mouse length', () => {
  const r = polarTarget(O, { x: 3, y: 4 }, { snapAngle: false, lockLen: 10 })
  expect(r.p.x).toBeCloseTo(6); expect(r.p.y).toBeCloseTo(8); expect(r.len).toBe(10)
  const a = polarTarget(O, { x: 10, y: 0 }, { snapAngle: false, lockAng: 45 })
  expect(a.p.x).toBeCloseTo(5, 6)   // 10 projected on the 45° direction is 7.07 → (5, 5)
  expect(a.p.y).toBeCloseTo(5)
})

test('both typed: exact point, with clean axis values', () => {
  expect(polarTarget(O, { x: 3, y: 3 }, { snapAngle: false, lockLen: 5, lockAng: 90 }).p).toEqual({ x: 0, y: 5 })
  expect(polarTarget(O, { x: 3, y: 3 }, { snapAngle: false, lockLen: 5, lockAng: 270 })).toMatchObject({ p: { x: 0, y: -5 }, angDeg: 270 })
  expect(polarTarget({ x: 10, y: 10 }, { x: 0, y: 0 }, { snapAngle: false, lockLen: 4, lockAng: 180 }).p).toEqual({ x: 6, y: 10 })
})

test('two lengths for a box, each overridable, sign follows the mouse', () => {
  expect(boxTarget(O, { x: 7, y: 3 })).toEqual({ x: 7, y: 3 })
  expect(boxTarget(O, { x: 7, y: 3 }, 20)).toEqual({ x: 20, y: 3 })
  expect(boxTarget(O, { x: -7, y: -3 }, 20, 10)).toEqual({ x: -20, y: -10 })
  expect(boxTarget(O, { x: 7, y: 3 }, undefined, undefined, true)).toEqual({ x: 7, y: 7 })
})

test('center rectangle: symmetric about the first point, typed sizes are full width/height', () => {
  const c = { x: 100, y: 50 }
  expect(centerBox(c, { x: 110, y: 58 })).toMatchObject({ corner: { x: 110, y: 58 }, hx: 10, hy: 8 })
  const typed = centerBox(c, { x: 90, y: 40 }, 40, 20)            // mouse lower-left, sizes typed
  expect(typed).toMatchObject({ hx: 20, hy: 10, corner: { x: 80, y: 40 } })
  expect(centerBox(c, { x: 105, y: 52 }, 30)).toMatchObject({ hx: 15, hy: 2 })   // only the width typed: height follows the mouse
  expect(centerBox(c, { x: 110, y: 52 }, undefined, undefined, true)).toMatchObject({ hx: 10, hy: 10 })   // Shift = square
})

test('rounded length and angle: oblique segments get neat measures', () => {
  const r = polarTarget(O, { x: 30.04, y: 19.99 }, { snapAngle: true, lenStep: 0.1, angStep: 1 })
  expect(r.angDeg).toBe(34); expect(r.len).toBeCloseTo(36.1, 9); expect(r.axis).toBeNull()
  expect(Math.hypot(r.p.x, r.p.y)).toBeCloseTo(36.1, 9)                       // the real distance is the rounded one, no thousandths
  expect(Math.atan2(r.p.y, r.p.x) * 180 / Math.PI).toBeCloseTo(34, 9)
})
test('rounded measures keep axis segments exact and respect typed values', () => {
  const h = polarTarget(O, { x: 25.04, y: 0.3 }, { snapAngle: true, lenStep: 0.1, angStep: 1 })
  expect(h.p).toEqual({ x: 25, y: 0 }); expect(h.axis).toBe('h'); expect(h.len).toBe(25)
  const near = polarTarget(O, { x: 20, y: 0.1 }, { snapAngle: false, lenStep: 0.1, angStep: 1 })   // 0.29° rounds onto the axis
  expect(near.axis).toBe('h'); expect(near.p).toEqual({ x: 20, y: 0 })
  expect(polarTarget(O, { x: 30, y: 20 }, { snapAngle: true, lenStep: 0.1, angStep: 1, lockLen: 40 }).len).toBe(40)
  expect(polarTarget(O, { x: 30, y: 20 }, { snapAngle: false, lenStep: 0.1, angStep: 1, lockAng: 45 }).angDeg).toBe(45)
})
