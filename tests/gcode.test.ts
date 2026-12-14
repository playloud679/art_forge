// G-code safety details found in an external review: spindle spin-up wait, entry moves, cutting data on light machines,
// park height before going home, overcut through the spoilboard, no repeated lines. Docs: docs/modules/core/post.md
import { readFileSync, readdirSync } from 'node:fs'
import { expect, test } from 'vitest'
import { DEFAULT_DWELL, isGcode, parseCon, runPost } from '../src/core/post'
import { generate, PECK_CLEAR, rampFor } from '../src/core/toolpath'
import { cutData, DEFAULT_MACHINE, DEFLECTION_MAX, LIBRARY, LIGHT_FACTOR, MATERIALS, materialById } from '../src/core/tools'
import { jobOf, makeToolpath, toRuntime } from '../src/core/toolpaths'
import { DEFAULT_POST, postFile } from '../src/ui/posts'
import type { OpParams, Shape } from '../src/core/types'

const tool = (d: number, s: number): OpParams['tool'] => ({ name: `Flat Ø${d} 2F`, diameter: d, spindle: s, feed: 1000, plunge: 300 })
const sq: Shape = { id: 1, closed: true, pts: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 50 }] }
const P = (kind: OpParams['kind'], t = tool(6, 18000)): OpParams => ({ kind, tool: t, depth: 6, passDepth: 3, safeZ: 5, stepover: 0.4 })
const job = { fileName: 'j', xSize: 50, ySize: 50, zMaterial: 18, safeZ: 5 }
const post = (f: string) => parseCon(readFileSync(`src/postp/${f}.con`, 'utf8'))
const lines = (nc: string) => nc.split(/\r?\n/).filter(Boolean).map(l => l.replace(/^N\d+/, ''))
const GCODE_POSTS = readdirSync('src/postp').map(f => f.replace(/\.con$/, '')).filter(f => isGcode(post(f)))

test('every bundled G-code post waits after M3, in seconds (G4 P3), at the start and after a tool change', () => {
  expect(GCODE_POSTS.sort()).toEqual(['gcode_g17_mm', 'gcode_inch', 'gcode_mm', 'grbl_mm', 'mach3_mm'])
  const paths = [generate([sq], P('pocket')), generate([sq], P('profile-out', tool(3, 24000)))].map((t, i) => ({ ...t, tool: { ...t.tool, number: i + 1 } }))
  for (const f of GCODE_POSTS) {
    const l = lines(runPost(post(f), paths, job))
    const m3 = l.flatMap((x, i) => /M0?3\b/.test(x) ? [i] : [])
    expect(m3.length, f).toBe(2)                                          // start + the change to tool 2
    for (const i of m3) expect(l[i + 1], `${f} after ${l[i]}`).toBe(`G4P${DEFAULT_DWELL}`)
  }
  expect(DEFAULT_DWELL).toBe(3)
})

test('the spin-up wait is configurable; 0 leaves it out', () => {
  const tp = [generate([sq], P('profile-out'))]
  for (const f of GCODE_POSTS) {
    expect(lines(runPost(post(f), tp, { ...job, dwell: 1.5 })), f).toContain('G4P1.5')
    expect(runPost(post(f), tp, { ...job, dwell: 0 }), f).not.toMatch(/G4P/)
  }
  expect(runPost(post('hpgl'), tp, job)).not.toMatch(/G4P/)                // a plotter has no spindle
})

test('profiles and pockets ramp in by default (10 × pass, about 6°); 0 turns it off; drilling and V-carve never ramp', () => {
  expect(rampFor('profile-out', 6)).toBe(60)
  expect(rampFor('pocket', 3)).toBe(30)
  expect(rampFor('profile-in', 3, 12)).toBe(12)
  expect(rampFor('profile-out', 6, 0)).toBeUndefined()
  expect(rampFor('drill', 3)).toBeUndefined()
  expect(rampFor('vcarve', 3)).toBeUndefined()
  // with the default ramp no pass goes straight down into uncut material: plunges stop at the surface or the previous pass
  const p = { ...P('profile-out'), ramp: rampFor('profile-out', 3) }
  const m = generate([sq], p).moves
  expect(m.filter(q => q.kind === 'plunge').map(q => q.z)).toEqual([0, -3])
})

test('later passes come down in rapid to just above the depth already cut, not from safe Z at plunge feed', () => {
  const m = generate([sq], { ...P('profile-out'), ramp: 20 }).moves
  const second = m.findIndex((q, i) => i > 2 && q.kind === 'plunge')
  expect(m[second - 1]).toMatchObject({ kind: 'rapid', z: -3 + PECK_CLEAR })        // rapid down to 0.5 mm above the first pass
  expect(m[second]).toMatchObject({ kind: 'plunge', z: -3 })
  // with tabs, a pass never comes down in rapid below what is left of the previous pass
  const t = generate([sq], { ...P('profile-out'), tabs: 4, tabWidth: 4, tabHeight: 2, passDepth: 1, ramp: 0 }).moves
  const downs = t.flatMap((q, i) => q.kind === 'rapid' && q.z < 5 && t[i + 1]?.kind === 'plunge' ? [[q.z, t[i + 1]!.z]] : [])
  expect(downs.length).toBe(5)                                                     // passes 2…6
  for (const [r, z] of downs) expect(r).toBeCloseTo(z! + 1 + PECK_CLEAR)            // 1 mm passes: 0.5 mm above the previous one
})

test('machine profile: the spindle maximum limits the speed and the feed is recomputed from the chip load', () => {
  const t = LIBRARY.find(x => x.name === 'Flat Ø6 2F')!, mdf = materialById('mdf'), free = 100_000   // no feed cap
  expect(cutData(t, mdf).spindle).toBe(21200)                                   // default machine: 8000–24000 rpm
  const fast = cutData(t, mdf, { rpmMin: 0, rpmMax: 24000, feedMax: free }), slow = cutData(t, mdf, { rpmMin: 0, rpmMax: 12000, feedMax: free })
  expect(slow.spindle).toBe(12000)
  // the same chip load per tooth at the lower speed: 0.28 mm × 2 flutes × 12000 rpm = 6720 mm/min
  expect(slow.feed).toBe(6720)
  expect(slow.feed / slow.spindle).toBeCloseTo(fast.feed / fast.spindle, 2)
})

test('light machine: LIGHT_FACTOR applied last, so feed, plunge and pass are at most half the rigid ones, capped or not', () => {
  expect(LIGHT_FACTOR).toBe(0.5)
  const mdf = materialById('mdf'), t = LIBRARY.find(x => x.name === 'Flat Ø6 2F')!
  // default machine (feedMax 6000 limits the feed): F6000 → F3000, plunge and pass halved too
  const r = cutData(t, mdf), l = cutData(t, mdf, { ...DEFAULT_MACHINE, light: true })
  expect([r.spindle, r.feed, r.plunge, r.pass]).toEqual([21200, 6000, 1800, 6])
  expect([l.spindle, l.feed, l.plunge, l.pass]).toEqual([21200, 3000, 900, 3])
  // every library cutter in every material, with the feed capped and not capped: never more than half, never a larger bend
  for (const mc of [DEFAULT_MACHINE, { rpmMin: 0, rpmMax: 12000, feedMax: 100_000 }, { rpmMin: 0, rpmMax: 12000, feedMax: 1500 }])
    for (const tool of LIBRARY) for (const m of MATERIALS) {
      const a = cutData(tool, m, mc, 30), b = cutData(tool, m, { ...mc, light: true }, 30), k = `${tool.name} ${m.id} ${mc.feedMax}`
      expect(b.spindle, k).toBe(a.spindle)
      expect(b.feed, k).toBeLessThanOrEqual(a.feed * LIGHT_FACTOR + 1e-9)
      expect(b.plunge, k).toBeLessThanOrEqual(a.plunge * LIGHT_FACTOR + 1e-9)
      expect(b.pass, k).toBeLessThanOrEqual(a.pass * LIGHT_FACTOR + 1e-9)
      expect(b.deflection, k).toBeLessThanOrEqual(a.deflection + 1e-12)
      if (!a.limited) expect(b.deflection, k).toBeLessThanOrEqual(DEFLECTION_MAX)
    }
  // not capped: exactly half (12000 rpm, 0.28 mm × 2 flutes: 6720 → 3360)
  expect(cutData(t, mdf, { rpmMin: 0, rpmMax: 12000, feedMax: 100_000, light: true }).feed).toBe(3360)
})

test('park height: [ZH] goes up to park Z (separate from safe Z) before the last move home and at a tool change', () => {
  const def = makeToolpath([sq], P('profile-out')), defs = [def]
  for (const f of GCODE_POSTS) {
    const l = lines(runPost(post(f), toRuntime(defs), { fileName: 'j', ...jobOf(defs, { w: 100, h: 100, t: 18 }, 25) }))
    const last = (re: RegExp) => l.reduce((at, x, i) => re.test(x) ? i : at, -1)
    const home = last(/^G0X[-\d.]+Y[-\d.]+$/), up = last(/^G0Z[-\d.]+$/)
    const k = post(f).units === 'INCH' ? 1 / 25.4 : 1
    expect(home, f).toBeGreaterThan(l.length - 4)                                                        // the last move goes home
    expect(up, f).toBeLessThan(home)                                                                     // after going up
    expect(+l[up]!.slice(3), f).toBeCloseTo(25 * k, 3)                                                   // to the park height
  }
  // in machine coordinates: with Z 0 on the bed the park height is above the surface, thickness included
  expect(jobOf(defs, { w: 100, h: 100, t: 18, z0: 'bottom' }, 25).parkZ).toBe(43)
  expect(jobOf(defs, { w: 100, h: 100, t: 18 }, 2).parkZ).toBe(5)                                         // never below safe Z
  // without a park height the post keeps the old meaning ([ZH] = safe Z)
  expect(lines(runPost(post('gcode_mm'), toRuntime(defs), job)).slice(-4)[0]).toBe('G0Z5.000')
})

test('overcut: a through profile goes overcut mm deeper, tabs stay at the same height above the bottom of the part', () => {
  const base: OpParams = { ...P('profile-out'), depth: 18, passDepth: 6, tabs: 4, tabWidth: 6, tabHeight: 2 }
  const minZ = (o: OpParams) => Math.min(...generate([sq], o).moves.map(q => q.z))
  // the Z the tool holds over the tabs: the highest Z of the feeds of the last (deepest) pass
  const tabTops = (o: OpParams) => { const m = generate([sq], o).moves, deep = Math.min(...m.map(q => q.z)); const last = m.slice(m.findIndex(q => q.z === deep)); return [...new Set(last.filter(q => q.kind === 'feed' && q.z > deep).map(q => +q.z.toFixed(6)))] }
  expect(minZ(base)).toBeCloseTo(-18)
  expect(generate([sq], { ...base, overcut: 0 }).moves).toEqual(generate([sq], base).moves)        // default 0: unchanged
  const oc = { ...base, overcut: 0.5 }
  expect(minZ(oc)).toBeCloseTo(-18.5)                                                             // into the spoilboard
  expect(tabTops(base)).toEqual([-16])
  expect(tabTops(oc)).toEqual([-16])                                                              // still 2 mm above the bottom (-18)
  // pockets ignore it: they never cut through
  expect(minZ({ ...P('pocket'), overcut: 1 })).toBeCloseTo(-6)
})

test('no two consecutive identical lines, in any bundled post; line numbers stay continuous', () => {
  const t2 = { ...tool(3, 24000), name: 'Flat Ø3 2F' }
  const defs = [makeToolpath([sq], { ...P('profile-out'), tabs: 4, tabWidth: 6, tabHeight: 2, ramp: 20 }), makeToolpath([sq], { ...P('pocket', t2) }), makeToolpath([sq], P('drill'))]
  for (const f of readdirSync('src/postp').map(x => x.replace(/\.con$/, ''))) {
    for (const j of [job, { fileName: 'j', ...jobOf(defs) }]) {                 // without and with a park height
      const raw = runPost(post(f), toRuntime(defs), j).split(/\r?\n/).filter(Boolean), l = raw.map(x => x.replace(/^N\d+/, ''))
      const dup = l.findIndex((x, i) => i > 0 && x === l[i - 1])
      expect(dup, `${f}: ${l[dup]}`).toBe(-1)
      if (/^N\d/.test(raw[0]!)) raw.forEach((x, i) => expect(+x.match(/^N(\d+)/)![1]!, f).toBe(10 + 10 * i))
    }
  }
})

test('the default post is gcode_g17_mm (straight moves, G17); its old name gcode_arc_mm still finds it', () => {
  expect(DEFAULT_POST).toBe('gcode_g17_mm.con')
  expect(postFile()).toBe('gcode_g17_mm.con')
  for (const q of ['gcode_arc_mm', 'GCODE_ARC_MM.con', 'gcode_g17_mm']) expect(postFile(q)).toBe('gcode_g17_mm.con')
  expect(postFile('no_such_post')).toBeUndefined()
  const tp = [generate([sq], P('profile-out'))]
  const l = lines(runPost(post('gcode_g17_mm'), tp, job))
  expect(l[0]).toBe('G21G90G17')
  expect(l.some(x => /^G0?[23](?!\d)/.test(x))).toBe(false)                       // no arcs: the name no longer promises them
  expect(post('gcode_g17_mm').description).toMatch(/straight/)
})
