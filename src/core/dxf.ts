// Docs: docs/modules/core/dxf.md
import DxfParser from 'dxf-parser'
import type { Pt, Shape } from './types'

let nextId = 1

function circle(c: Pt, r: number, n = 72): Pt[] {
  return Array.from({ length: n }, (_, i) => ({ x: c.x + r * Math.cos((2 * Math.PI * i) / n), y: c.y + r * Math.sin((2 * Math.PI * i) / n) }))
}

/** Parse DXF text into closed/open polylines. Arcs and circles are linearized. */
export function parseDxf(text: string): Shape[] {
  const dxf: any = new DxfParser().parseSync(text)
  const shapes: Shape[] = []
  for (const e of dxf?.entities ?? []) {
    if (e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') {
      const pts: Pt[] = (e.vertices ?? []).map((v: any) => ({ x: v.x, y: v.y }))
      if (pts.length > 1) shapes.push({ id: nextId++, pts, closed: !!e.shape })
    } else if (e.type === 'CIRCLE') {
      shapes.push({ id: nextId++, pts: circle(e.center, e.radius), closed: true })
    } else if (e.type === 'LINE') {
      shapes.push({ id: nextId++, pts: e.vertices.map((v: any) => ({ x: v.x, y: v.y })), closed: false })
    } else if (e.type === 'ARC') {
      const a0 = e.startAngle, a1 = e.endAngle > e.startAngle ? e.endAngle : e.endAngle + 2 * Math.PI
      const n = Math.max(8, Math.ceil(((a1 - a0) / (2 * Math.PI)) * 72))
      const pts = Array.from({ length: n + 1 }, (_, i) => ({ x: e.center.x + e.radius * Math.cos(a0 + ((a1 - a0) * i) / n), y: e.center.y + e.radius * Math.sin(a0 + ((a1 - a0) * i) / n) }))
      shapes.push({ id: nextId++, pts, closed: false })
    }
  }
  return shapes
}
