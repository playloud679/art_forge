// Docs: docs/modules/core/dxf.md
// DXF (ASCII) reader for the 2D entities a CAM drawing needs. A DXF file is a flat list of (group code, value) line
// pairs; entities are the pairs between one `0 <TYPE>` and the next `0`. Only the ENTITIES section is read.
import type { Pt, Shape } from './types'

let nextId = 1
const SEG = 72                                   // segments for a full circle; arcs get their share, at least 2

/** Points of an arc from angle a0 to a1 (radians, a1 > a0 for counter-clockwise), both ends included. */
function arcPts(c: Pt, r: number, a0: number, a1: number, min = 2): Pt[] {
  const n = Math.max(min, Math.ceil((Math.abs(a1 - a0) / (2 * Math.PI)) * SEG))
  return Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) } })
}

/** The arc from p to q with DXF bulge b (tan of a quarter of the included angle, positive = counter-clockwise), q excluded. */
function bulgePts(p: Pt, q: Pt, b: number): Pt[] {
  const th = 4 * Math.atan(b), dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy)
  if (!b || d === 0) return [p]
  const r = d / (2 * Math.sin(th / 2))                      // signed: negative for clockwise
  const h = r * Math.cos(th / 2)                            // centre's distance from the chord midpoint, to its left
  const c = { x: (p.x + q.x) / 2 - (dy / d) * h, y: (p.y + q.y) / 2 + (dx / d) * h }
  const a0 = Math.atan2(p.y - c.y, p.x - c.x)
  return arcPts(c, Math.abs(r), a0, a0 + th).slice(0, -1)
}

/** Group code → values of one entity, in order (a vertex list repeats codes 10/20/42). */
type Ent = { type: string; g: [number, string][] }
const num = (e: Ent, code: number, def = 0) => { const v = e.g.find(([c]) => c === code); return v ? parseFloat(v[1]) : def }

/** Parse DXF text into closed/open polylines. Arcs, circles and polyline bulges are linearized. */
export function parseDxf(text: string): Shape[] {
  const lines = text.split(/\r?\n/)
  const ents: Ent[] = []
  let inEntities = false, cur: Ent | null = null, prev = ''
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = parseInt(lines[i]!.trim(), 10), val = lines[i + 1]!.trim()
    if (Number.isNaN(code)) throw new Error('not a DXF text file (binary DXF is not supported)')
    if (code === 0) {
      if (cur) ents.push(cur)
      if (val === 'EOF') break
      cur = null
      if (val === 'ENDSEC') inEntities = false
      else if (inEntities) cur = { type: val, g: [] }
    } else if (code === 2 && prev === 'SECTION') inEntities = val === 'ENTITIES'
    else if (cur) cur.g.push([code, val])
    prev = code === 0 ? val : prev
  }

  const shapes: Shape[] = []
  const add = (e: Ent, pts: Pt[], closed: boolean) => {
    if (pts.length < 2) return
    if (num(e, 230, 1) < 0) for (const p of pts) p.x = -p.x    // extrusion (0,0,-1): the entity's own X axis points left
    shapes.push({ id: nextId++, pts, closed })
  }
  /** Vertices with bulges → points; a closed polyline also bulges from the last vertex back to the first. */
  const poly = (vs: { p: Pt; b: number }[], closed: boolean): Pt[] =>
    vs.flatMap((v, k) => k + 1 < vs.length ? bulgePts(v.p, vs[k + 1]!.p, v.b) : closed ? bulgePts(v.p, vs[0]!.p, v.b) : [v.p])

  for (let k = 0; k < ents.length; k++) {
    const e = ents[k]!
    if (e.type === 'LINE') add(e, [{ x: num(e, 10), y: num(e, 20) }, { x: num(e, 11), y: num(e, 21) }], false)
    else if (e.type === 'CIRCLE') add(e, arcPts({ x: num(e, 10), y: num(e, 20) }, num(e, 40), 0, 2 * Math.PI).slice(0, -1), true)
    else if (e.type === 'ARC') {
      const a0 = (num(e, 50) * Math.PI) / 180, a1 = (num(e, 51) * Math.PI) / 180
      add(e, arcPts({ x: num(e, 10), y: num(e, 20) }, num(e, 40), a0, a1 > a0 ? a1 : a1 + 2 * Math.PI, 8), false)
    } else if (e.type === 'LWPOLYLINE') {
      const vs: { p: Pt; b: number }[] = []
      for (const [c, v] of e.g) {
        if (c === 10) vs.push({ p: { x: parseFloat(v), y: 0 }, b: 0 })
        else if (c === 20 && vs.length) vs[vs.length - 1]!.p.y = parseFloat(v)
        else if (c === 42 && vs.length) vs[vs.length - 1]!.b = parseFloat(v)
      }
      const closed = (num(e, 70) & 1) === 1
      add(e, poly(vs, closed), closed)
    } else if (e.type === 'POLYLINE') {
      // old-style polyline: its vertices are the VERTEX entities that follow, up to SEQEND
      const vs: { p: Pt; b: number }[] = []
      while (ents[k + 1]?.type === 'VERTEX') { const v = ents[++k]!; vs.push({ p: { x: num(v, 10), y: num(v, 20) }, b: num(v, 42) }) }
      if (ents[k + 1]?.type === 'SEQEND') k++
      const closed = (num(e, 70) & 1) === 1
      add(e, poly(vs, closed), closed)
    }
  }
  return shapes
}
