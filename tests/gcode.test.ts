// G-code safety details found in an external review: spindle spin-up wait, entry moves, cutting data on light machines,
// park height before going home, overcut through the spoilboard, no repeated lines. Docs: docs/modules/core/post.md
import { readFileSync, readdirSync } from 'node:fs'
import { expect, test } from 'vitest'
import { DEFAULT_DWELL, isGcode, parseCon, runPost } from '../src/core/post'
import { generate } from '../src/core/toolpath'
import type { OpParams, Shape } from '../src/core/types'

const tool = (d: number, s: number): OpParams['tool'] => ({ name: `Flat Ø${d} 2F`, diameter: d, spindle: s, feed: 1000, plunge: 300 })
const sq: Shape = { id: 1, closed: true, pts: [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 50 }] }
const P = (kind: OpParams['kind'], t = tool(6, 18000)): OpParams => ({ kind, tool: t, depth: 6, passDepth: 3, safeZ: 5, stepover: 0.4 })
const job = { fileName: 'j', xSize: 50, ySize: 50, zMaterial: 18, safeZ: 5 }
const post = (f: string) => parseCon(readFileSync(`src/postp/${f}.con`, 'utf8'))
const lines = (nc: string) => nc.split(/\r?\n/).filter(Boolean).map(l => l.replace(/^N\d+/, ''))
const GCODE_POSTS = readdirSync('src/postp').map(f => f.replace(/\.con$/, '')).filter(f => isGcode(post(f)))

test('every bundled G-code post waits after M3, in seconds (G4 P3), at the start and after a tool change', () => {
  expect(GCODE_POSTS.sort()).toEqual(['gcode_arc_mm', 'gcode_inch', 'gcode_mm', 'grbl_mm', 'mach3_mm'])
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
