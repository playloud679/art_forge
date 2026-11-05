import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { Doc } from '../src/core/doc'
import { parseCon, runPost, toolChanges } from '../src/core/post'
import { rectShape } from '../src/core/ops'
import { defaultName, jobOf, makeToolpath, movesOf, originOf, toRuntime } from '../src/core/toolpaths'
import type { OpParams } from '../src/core/types'

const sq = rectShape({ x: 0, y: 0 }, { x: 50, y: 50 })
const P = (kind: OpParams['kind'], d = 6, feed = 1000): OpParams => ({ kind, tool: { name: '', diameter: d, spindle: 12000, feed, plunge: 300 }, depth: 6, passDepth: 3, safeZ: 5, stepover: 0.4 })

test('default name follows ArtCAM style and the toolpath snapshots its vectors', () => {
  const t = makeToolpath([sq], P('pocket'))
  expect(t.name).toBe('[Tasca] Fresa Ø6')
  sq.pts[0]!.x = -999            // later edits of the vector must not change the toolpath
  expect(t.source[0]!.pts[0]!.x).toBe(0); sq.pts[0]!.x = 0
  expect(defaultName(P('profile-out', 3))).toBe('[Profilo esterno] Fresa Ø3')
})

test('moves are cached per definition and recomputed when the definition is replaced', () => {
  const a = makeToolpath([sq], P('profile-on'))
  expect(movesOf(a)).toBe(movesOf(a))
  const b = { ...a, params: { ...a.params, depth: 12 } }
  expect(movesOf(b)).not.toBe(movesOf(a))
  expect(movesOf(b).length).toBeGreaterThan(movesOf(a).length)
})

test('tool numbers are shared by identical tools, in order of first use', () => {
  const rt = toRuntime([makeToolpath([sq], P('profile-out', 6)), makeToolpath([sq], P('pocket', 3)), makeToolpath([sq], P('profile-in', 6))])
  expect(rt.map(t => t.tool.number)).toEqual([1, 2, 1])
})

test('document keeps several toolpaths with selection, reorder, delete and undo', () => {
  const d = new Doc()
  const a = makeToolpath([sq], P('profile-out')), b = makeToolpath([sq], P('pocket', 3)), c = makeToolpath([sq], P('drill', 4))
  d.checkpoint(); d.addToolpath(a); d.checkpoint(); d.addToolpath(b); d.checkpoint(); d.addToolpath(c)
  expect(d.toolpaths.map(t => t.id)).toEqual([a.id, b.id, c.id]); expect(d.tpSel).toEqual([c.id])
  d.checkpoint(); d.moveToolpath(c.id, -1); expect(d.toolpaths.map(t => t.id)).toEqual([a.id, c.id, b.id])
  d.checkpoint(); d.tpSel = [a.id, b.id]; d.removeToolpaths(d.tpSel)
  expect(d.toolpaths.map(t => t.id)).toEqual([c.id]); expect(d.tpSel).toEqual([])
  d.undo(); expect(d.toolpaths).toHaveLength(3)
  d.undo(); expect(d.toolpaths.map(t => t.id)).toEqual([a.id, b.id, c.id])
})

test('editing replaces a definition in place in the list', () => {
  const d = new Doc(); const a = makeToolpath([sq], P('profile-out')); d.addToolpath(a)
  d.replaceToolpath({ ...a, name: 'Rinominato', params: { ...a.params, depth: 9 } })
  expect(d.toolpaths).toHaveLength(1); expect(d.toolpaths[0]!.name).toBe('Rinominato'); expect(d.toolpaths[0]!.params.depth).toBe(9)
})

test('job size covers every toolpath', () => {
  const far = rectShape({ x: 100, y: 0 }, { x: 150, y: 20 })
  const j = jobOf([makeToolpath([sq], P('pocket')), makeToolpath([far], { ...P('profile-on'), depth: 10 })])
  expect(j.xSize).toBe(150); expect(j.zMaterial).toBe(10)
  expect(jobOf([makeToolpath([sq], P('pocket'))], { w: 200, h: 150, t: 18 }).zMaterial).toBe(18)   // the material thickness wins when given
})

test('G-code of several toolpaths changes tool only when the tool changes', () => {
  const cfg = parseCon(readFileSync('src/postp/Axyz_MultiTool_MM.con', 'utf8'))
  const defs = [makeToolpath([sq], P('profile-out', 6)), makeToolpath([sq], P('pocket', 6)), makeToolpath([sq], P('profile-in', 3))]
  const nc = runPost(cfg, toRuntime(defs), { fileName: 'j', ...jobOf(defs) })
  const tcs = nc.split(/\r?\n/).filter(l => /T\d+M6/.test(l)).map(l => l.replace(/^N\d+/, ''))
  // program start with tool 1, then exactly one change (to tool 2); the second path keeps tool 1
  expect(tcs).toEqual(['T1M6', 'G00T2M6'])
})

test('machine zero: page corner or centre, top or bottom of the material', () => {
  const pg = { w: 200, h: 100, t: 18 }
  expect(originOf(pg)).toEqual({ x: 0, y: 0, z: 0 })
  expect(originOf({ ...pg, xy: 'tr', z0: 'bottom' })).toEqual({ x: 200, y: 100, z: -18 })
  expect(originOf({ ...pg, xy: 'c' })).toEqual({ x: 100, y: 50, z: 0 })
  const def = makeToolpath([sq], P('pocket')), o = originOf({ ...pg, xy: 'c', z0: 'bottom' })
  const a = movesOf(def), b = toRuntime([def], o)[0]!.moves
  expect(b[1]).toEqual({ ...a[1]!, x: a[1]!.x - 100, y: a[1]!.y - 50, z: a[1]!.z + 18 })
  expect(jobOf([def], { ...pg, z0: 'bottom' }).safeZ).toBe(def.params.safeZ + 18)
})

test('manual tool change: pause (M5, M0, M3 at the new speed) between toolpaths with different tools', () => {
  const tool = (d: number, s: number): OpParams['tool'] => ({ name: `Piana Ø${d} 2T`, diameter: d, spindle: s, feed: 1000, plunge: 300 })
  const defs = [makeToolpath([sq], { ...P('pocket'), tool: tool(6, 18000) }), makeToolpath([sq], { ...P('profile-in'), tool: tool(6, 18000) }), makeToolpath([sq], { ...P('profile-out'), tool: tool(3, 24000) })]
  const rt = toRuntime(defs), job = { fileName: 'j', ...jobOf(defs) }
  // a G-code post without a TOOLCHANGE block always pauses: before, the change was lost
  const plain = parseCon(readFileSync('src/postp/gcode_mm.con', 'utf8'))
  const lines = runPost(plain, rt, job).split(/\r?\n/)
  expect(lines).toContain('(UTENSILE T1 Piana D6 2T)')
  const at = lines.indexOf('M0')
  expect(lines.filter(l => l === 'M0')).toHaveLength(1)                       // one change only: same tool for the first two
  expect(lines.slice(at - 3, at + 3)).toEqual(['G0Z5.000', 'M5', '(CAMBIO UTENSILE: MONTA T2 Piana D3 2T - AZZERA Z - RIPRENDI)', 'M0', 'S24000M3', 'G4P3'])
  expect(toolChanges(plain, rt)).toEqual({ changes: 1, pauses: 1 })
  // a post with an automatic tool change keeps it, unless pause is asked for
  const atc = parseCon(readFileSync('src/postp/Axyz_MultiTool_MM.con', 'utf8'))
  expect(runPost(atc, rt, job)).not.toMatch(/\bM0\b/)
  const paused = runPost(atc, rt, { ...job, pause: true }).split(/\r?\n/).map(l => l.replace(/^N\d+/, ''))
  expect(paused).toContain('M0'); expect(paused.some(l => /T2M6/.test(l))).toBe(false)
  // not G-code (plotter): never a pause
  const hpgl = parseCon(readFileSync('src/postp/2dHPGL.con', 'utf8'))
  expect(toolChanges(hpgl, rt, true).pauses).toBe(0)
})
