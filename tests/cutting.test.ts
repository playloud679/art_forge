import { expect, test } from 'vitest'
import { rectShape } from '../src/core/ops'
import { generate, orient } from '../src/core/toolpath'
import type { Move, OpParams } from '../src/core/types'

// 100 × 50 rectangle, Ø6, 6 mm deep in two 3 mm passes
const sq = rectShape({ x: 0, y: 0 }, { x: 100, y: 50 })
const P = (kind: OpParams['kind'], extra: Partial<OpParams> = {}): OpParams => ({ kind, tool: { name: '', diameter: 6, spindle: 12000, feed: 1000, plunge: 300 }, depth: 6, passDepth: 3, safeZ: 5, stepover: 0.4, ...extra })

/** The laps of a toolpath: the cutting moves between each plunge from safe Z and the next retract. */
function laps(m: Move[]): Move[][] {
  const out: Move[][] = []; let cur: Move[] | null = null
  for (const q of m) {
    if (q.kind === 'rapid') { if (cur?.length) out.push(cur); cur = null }
    else (cur ??= []).push(q)
  }
  return out
}
/** Signed area of a lap: > 0 counter-clockwise. */
const turn = (l: Move[]) => l.reduce((s, a, i) => { const b = l[(i + 1) % l.length]!; return s + a.x * b.y - b.x * a.y }, 0) / 2
const maxX = (l: Move[]) => Math.max(...l.map(q => q.x))

test('orient: climb keeps the wall on the right of the travel', () => {
  const ccw = sq.pts
  expect(orient(ccw, true, 'climb')).toBe(ccw)                 // wall outside, counter-clockwise: wall on the right
  expect(orient(ccw, false, 'climb')).toEqual([...ccw].reverse())
  expect(orient(ccw, false, 'conv')).toBe(ccw)
})

test('cutting direction: climb by default, conventional on request, for profiles and pockets', () => {
  const dirOf = (kind: OpParams['kind'], dir?: OpParams['dir']) => Math.sign(turn(laps(generate([sq], P(kind, { dir })).moves)[0]!))
  expect(dirOf('profile-out')).toBe(-1); expect(dirOf('profile-out', 'conv')).toBe(1)   // part inside: climb goes clockwise
  expect(dirOf('profile-in')).toBe(1); expect(dirOf('profile-in', 'conv')).toBe(-1)     // material outside: climb goes counter-clockwise
  expect(dirOf('pocket')).toBe(1); expect(dirOf('pocket', 'conv')).toBe(-1)
  expect(dirOf('profile-on')).toBe(dirOf('profile-on', 'conv'))                          // on the line: as drawn
})

test('allowance: roughing stays away from the wall, one finishing lap at full depth cuts it', () => {
  const L = laps(generate([sq], P('profile-out', { allowance: 0.5 })).moves)
  expect(L).toHaveLength(3)
  expect(maxX(L[0]!)).toBeCloseTo(103.5, 1); expect(maxX(L[1]!)).toBeCloseTo(103.5, 1)
  expect(maxX(L[2]!)).toBeCloseTo(103, 1); expect(Math.min(...L[2]!.map(q => q.z))).toBe(-6)
  expect(L[2]!.filter(q => q.kind === 'plunge')).toHaveLength(1)                        // straight to full depth
  const pk = laps(generate([sq], P('pocket', { allowance: 0.5 })).moves)
  expect(maxX(pk[0]!)).toBeCloseTo(96.5, 1); expect(maxX(pk[pk.length - 1]!)).toBeCloseTo(97, 1)
  expect(laps(generate([sq], P('profile-on', { allowance: 0.5 })).moves)).toHaveLength(2) // on the line: no allowance
})

test('allowance with tabs: the finishing lap lifts where the roughing did', () => {
  const m = generate([sq], P('profile-out', { allowance: 1, tabs: 3, tabWidth: 6, tabHeight: 2 })).moves
  const lifts = (l: Move[]) => l.filter((q, i) => i && q.kind === 'feed' && q.z > l[i - 1]!.z && q.x === l[i - 1]!.x && q.y === l[i - 1]!.y)
  const L = laps(m), rough = lifts(L[1]!), fin = lifts(L[2]!)
  expect(fin).toHaveLength(3); expect(rough).toHaveLength(3)
  for (const f of fin) expect(Math.min(...rough.map(r => Math.hypot(r.x - f.x, r.y - f.y)))).toBeLessThan(2)   // within twice the allowance (tabs near a rounded corner shift a little)
})

test('peck drilling: out to safe Z after each peck, then fast back down to just above the bottom', () => {
  const m = generate([sq], P('drill', { depth: 6, passDepth: 2 })).moves
  expect(m.map(q => `${q.kind[0]}${q.z}`).join(' ')).toBe('r5 p-2 r5 r-1.5 p-4 r5 r-3.5 p-6 r5')
})

test('finishing direction: climb roughing, conventional finishing lap', () => {
  const L = laps(generate([sq], P('profile-out', { allowance: 0.5, finishDir: 'conv' })).moves)
  expect(Math.sign(turn(L[0]!))).toBe(-1)                 // roughing: climb (clockwise around the part)
  expect(Math.sign(turn(L[2]!))).toBe(1)                  // finishing: conventional
  const pk = laps(generate([sq], P('pocket', { allowance: 0.5, finishDir: 'conv' })).moves)
  expect(Math.sign(turn(pk[0]!))).toBe(1); expect(Math.sign(turn(pk[pk.length - 1]!))).toBe(-1)
})

test('spring pass: one more full-depth lap on the finished contour, with or without allowance', () => {
  const a = laps(generate([sq], P('profile-out', { allowance: 0.5, springPass: true })).moves)
  expect(a).toHaveLength(4)
  expect(maxX(a[3]!)).toBeCloseTo(103, 1); expect(Math.min(...a[3]!.map(q => q.z))).toBe(-6)
  const b = laps(generate([sq], P('profile-out', { springPass: true, finishDir: 'conv' })).moves)
  expect(b).toHaveLength(3); expect(Math.sign(turn(b[2]!))).toBe(1)
  expect(laps(generate([sq], P('pocket', { springPass: true })).moves).at(-1)!.every(q => q.z === -6 || q.kind === 'plunge')).toBe(true)
})
