// Docs: docs/modules/core/svg.md
// SVG import without a DOM: paths (all commands, arcs included), rect, circle, ellipse, line, polyline, polygon, nested
// transforms, viewBox and physical units. Fill, stroke, text, <use> and images are ignored.
import { mk } from './ops'
import type { Pt, Shape } from './types'

/** Affine matrix [a, b, c, d, e, f]: x' = a·x + c·y + e, y' = b·x + d·y + f. */
type M = [number, number, number, number, number, number]
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]
const apply = (m: M, p: Pt): Pt => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] })

/** mm per unit of an SVG length; plain numbers are CSS pixels (96 per inch). */
const UNIT: Record<string, number> = { '': 25.4 / 96, px: 25.4 / 96, mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6 }
function lengthMm(v: string | undefined): number | null {
  const m = v?.trim().match(/^([-+]?[\d.]+(?:e[-+]?\d+)?)\s*(px|mm|cm|in|pt|pc)?$/i)
  return m ? +m[1]! * UNIT[(m[2] ?? '').toLowerCase()]! : null
}
const nums = (s: string) => (s.match(/[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/g) ?? []).map(Number)

/** The transform attribute as one matrix. */
export function parseTransform(s: string): M {
  let m: M = [1, 0, 0, 1, 0, 0]
  for (const [, fn, args] of s.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const a = nums(args!), r = ((a[0] ?? 0) * Math.PI) / 180
    let t: M | null = null
    if (fn === 'matrix' && a.length === 6) t = a as M
    else if (fn === 'translate') t = [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0]
    else if (fn === 'scale') t = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0]
    else if (fn === 'rotate') {
      const [cx, cy] = [a[1] ?? 0, a[2] ?? 0], c = Math.cos(r), sn = Math.sin(r)
      t = [c, sn, -sn, c, cx - c * cx + sn * cy, cy - sn * cx - c * cy]
    } else if (fn === 'skewX') t = [1, 0, Math.tan(r), 1, 0, 0]
    else if (fn === 'skewY') t = [1, Math.tan(r), 0, 1, 0, 0]
    if (t) m = mul(m, t)
  }
  return m
}

/**
 * Path data as polylines in user units; curves and arcs are cut into chords about `chord` user units long.
 * Each subpath is one polyline, closed when it ends with Z.
 */
export function parsePathData(d: string, chord: number): { pts: Pt[]; closed: boolean }[] {
  const out: { pts: Pt[]; closed: boolean }[] = []
  const NUM = /[\s,]*([-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?)/y
  let i = 0
  const skip = () => { while (i < d.length && /[\s,]/.test(d[i]!)) i++ }
  const hasNum = () => { skip(); return i < d.length && /[-+.\d]/.test(d[i]!) }
  const num = () => { NUM.lastIndex = i; const m = NUM.exec(d); if (!m) throw new Error('bad number'); i = NUM.lastIndex; return +m[1]! }
  const flag = () => { skip(); return d[i++] === '1' }      // flags may be written without separators («a5 5 0 015 5»)
  let cur: Pt = { x: 0, y: 0 }, start: Pt = cur, sub: Pt[] | null = null, prevCtl: Pt | null = null, prevCmd = ''
  const end = (closed: boolean) => { if (sub && sub.length >= 2) out.push({ pts: sub, closed }); sub = null }
  const line = (p: Pt) => { (sub ??= [cur]).push(p); cur = p }
  const steps = (len: number) => Math.max(2, Math.min(64, Math.ceil(len / chord)))
  const cubic = (c1: Pt, c2: Pt, p: Pt) => {
    const a = cur, n = steps(Math.hypot(c1.x - a.x, c1.y - a.y) + Math.hypot(c2.x - c1.x, c2.y - c1.y) + Math.hypot(p.x - c2.x, p.y - c2.y))
    for (let s = 1; s <= n; s++) {
      const t = s / n, u = 1 - t
      line({ x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p.x, y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p.y })
    }
  }
  const quad = (c: Pt, p: Pt) => {
    const a = cur, n = steps(Math.hypot(c.x - a.x, c.y - a.y) + Math.hypot(p.x - c.x, p.y - c.y))
    for (let s = 1; s <= n; s++) { const t = s / n, u = 1 - t; line({ x: u * u * a.x + 2 * u * t * c.x + t * t * p.x, y: u * u * a.y + 2 * u * t * c.y + t * t * p.y }) }
  }
  // elliptical arc, endpoint form → centre form (SVG 1.1, F.6.5)
  const arc = (rx: number, ry: number, rot: number, large: boolean, sweep: boolean, p: Pt) => {
    const a = cur
    rx = Math.abs(rx); ry = Math.abs(ry)
    if (!rx || !ry || (a.x === p.x && a.y === p.y)) return line(p)
    const phi = (rot * Math.PI) / 180, cs = Math.cos(phi), sn = Math.sin(phi)
    const dx = (a.x - p.x) / 2, dy = (a.y - p.y) / 2, x1 = cs * dx + sn * dy, y1 = -sn * dx + cs * dy
    const lam = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
    if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam) }
    const num2 = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1, den = rx * rx * y1 * y1 + ry * ry * x1 * x1
    const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num2 / den))
    const cx1 = (k * rx * y1) / ry, cy1 = (-k * ry * x1) / rx
    const cx = cs * cx1 - sn * cy1 + (a.x + p.x) / 2, cy = sn * cx1 + cs * cy1 + (a.y + p.y) / 2
    const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    const t0 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry)
    let dt = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry)
    if (!sweep && dt > 0) dt -= 2 * Math.PI; else if (sweep && dt < 0) dt += 2 * Math.PI
    const n = steps(Math.abs(dt) * Math.max(rx, ry))
    for (let s = 1; s <= n; s++) {
      const t = t0 + (dt * s) / n, ex = rx * Math.cos(t), ey = ry * Math.sin(t)
      line(s === n ? p : { x: cs * ex - sn * ey + cx, y: sn * ex + cs * ey + cy })
    }
  }
  while (true) {
    skip()
    if (i >= d.length) break
    let c = d[i]!
    if (/[a-zA-Z]/.test(c)) i++
    else if (prevCmd && hasNum()) c = prevCmd === 'M' ? 'L' : prevCmd === 'm' ? 'l' : prevCmd   // implicit repeat
    else break
    const rel = c === c.toLowerCase() && c !== 'z' ? 1 : 0, C = c.toUpperCase()
    const pt = (): Pt => { const x = num(), y = num(); return rel ? { x: cur.x + x, y: cur.y + y } : { x, y } }
    let ctl: Pt | null = null
    if (C === 'M') { end(false); cur = pt(); start = cur; sub = [cur] }
    else if (C === 'L') line(pt())
    else if (C === 'H') line({ x: rel ? cur.x + num() : num(), y: cur.y })
    else if (C === 'V') line({ x: cur.x, y: rel ? cur.y + num() : num() })
    else if (C === 'C') { const c1 = pt(), c2 = pt(), p = pt(); cubic(c1, c2, p); ctl = c2 }
    else if (C === 'S') {
      const c1: Pt = prevCtl && /[CS]/i.test(prevCmd) ? { x: 2 * cur.x - prevCtl.x, y: 2 * cur.y - prevCtl.y } : cur
      const c2 = pt(), p = pt(); cubic(c1, c2, p); ctl = c2
    } else if (C === 'Q') { const q = pt(), p = pt(); quad(q, p); ctl = q }
    else if (C === 'T') {
      const q: Pt = prevCtl && /[QT]/i.test(prevCmd) ? { x: 2 * cur.x - prevCtl.x, y: 2 * cur.y - prevCtl.y } : cur
      const p = pt(); quad(q, p); ctl = q
    } else if (C === 'A') { const rx = num(), ry = num(), rot = num(), large = flag(), sweep = flag(); arc(rx, ry, rot, large, sweep, pt()) }
    else if (C === 'Z') { if (sub && sub.length > 1) end(true); cur = start }
    else break
    prevCtl = ctl; prevCmd = c
  }
  end(false)
  return out
}

/** Tags whose content is never drawn. */
const SKIP = new Set(['defs', 'clipPath', 'mask', 'symbol', 'marker', 'pattern', 'title', 'desc', 'metadata', 'style', 'script', 'text', 'linearGradient', 'radialGradient', 'filter'])

/** Path data for the basic shapes (all drawn with the same path parser). */
function shapePath(tag: string, a: Record<string, string>): string | null {
  const n = (k: string) => parseFloat(a[k] ?? '0') || 0
  if (tag === 'path') return a.d ?? null
  if (tag === 'line') return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`
  if (tag === 'polyline' || tag === 'polygon') { const p = nums(a.points ?? ''); return p.length >= 4 ? 'M' + p.join(' ') + (tag === 'polygon' ? 'Z' : '') : null }
  if (tag === 'circle' || tag === 'ellipse') {
    const cx = n('cx'), cy = n('cy'), rx = tag === 'circle' ? n('r') : n('rx'), ry = tag === 'circle' ? n('r') : n('ry')
    return rx > 0 && ry > 0 ? `M${cx + rx} ${cy}A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}A${rx} ${ry} 0 1 1 ${cx + rx} ${cy}Z` : null
  }
  if (tag === 'rect') {
    const x = n('x'), y = n('y'), w = n('width'), h = n('height')
    if (!(w > 0 && h > 0)) return null
    let rx = a.rx !== undefined ? n('rx') : n('ry'), ry = a.ry !== undefined ? n('ry') : rx
    rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2)
    if (!(rx > 0 && ry > 0)) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`
    return `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}` +
      `H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`
  }
  return null
}

/**
 * The drawing of an SVG file as vectors in mm, Y up: the SVG page's bottom-left corner lands at (0, 0) when its size is
 * known, otherwise the drawing's own bottom-left corner. Throws with a message for the user when there is nothing to import.
 */
export function parseSvg(text: string): Shape[] {
  const src = text.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
  const shapes: Shape[] = []
  const stack: { m: M; hidden: boolean }[] = []
  let base: M | null = null, skip = 0, sized = false
  for (const [, close, tag, rawAttrs, selfClose] of src.matchAll(/<(\/?)([a-zA-Z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g)) {
    const name = tag!.replace(/^svg:/, '')
    if (close) { if (skip) { if (SKIP.has(name)) skip-- } else stack.pop(); continue }
    if (skip || SKIP.has(name)) { if (!selfClose && SKIP.has(name)) skip++; continue }
    const a: Record<string, string> = {}
    for (const [, k, , v1, v2] of rawAttrs!.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) a[k!] = v1 ?? v2 ?? ''
    let m: M
    if (name === 'svg' && !base) {
      // root: viewBox and physical size give the scale to mm; Y is flipped so the page's bottom edge is y = 0
      const vb = a.viewBox ? nums(a.viewBox) : null, W = lengthMm(a.width), H = lengthMm(a.height)
      const sx = vb && vb[2]! > 0 ? (W ?? vb[2]! * UNIT['']!) / vb[2]! : UNIT['']!, sy = vb && vb[3]! > 0 ? (H ?? vb[3]! * UNIT['']!) / vb[3]! : sx
      const s = Math.min(sx, sy), hMm = vb && vb[3]! > 0 ? vb[3]! * s : H
      sized = hMm !== null
      base = [s, 0, 0, -s, -(vb?.[0] ?? 0) * s, (hMm ?? 0) + (vb?.[1] ?? 0) * s]
      m = base
    } else m = stack.length ? stack[stack.length - 1]!.m : base ?? [UNIT['']!, 0, 0, -UNIT['']!, 0, 0]
    if (a.transform) m = mul(m, parseTransform(a.transform))
    const hidden = !!stack[stack.length - 1]?.hidden || a.display === 'none' || /display\s*:\s*none/.test(a.style ?? '')
    const d = hidden ? null : shapePath(name, a)
    if (d) {
      const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1
      try {
        for (const sp of parsePathData(d, 0.25 / scale)) {
          const pts = sp.pts.map(q => apply(m, q)).filter((q, k, arr) => !k || Math.hypot(q.x - arr[k - 1]!.x, q.y - arr[k - 1]!.y) > 1e-6)
          if (sp.closed && pts.length > 2 && Math.hypot(pts[0]!.x - pts[pts.length - 1]!.x, pts[0]!.y - pts[pts.length - 1]!.y) < 1e-6) pts.pop()
          if (pts.length >= (sp.closed ? 3 : 2)) shapes.push(mk(pts, sp.closed && pts.length >= 3))
        }
      } catch { /* a damaged path is skipped, the rest still imports */ }
    }
    if (!selfClose) stack.push({ m, hidden })
  }
  if (!base && !shapes.length) throw new Error('Il file non è un disegno SVG.')
  if (!shapes.length) throw new Error('Il disegno SVG non contiene tracciati da importare.')
  if (!sized) {
    // no page size: put the drawing's bottom-left corner at the origin
    const x0 = Math.min(...shapes.flatMap(s => s.pts.map(q => q.x))), y0 = Math.min(...shapes.flatMap(s => s.pts.map(q => q.y)))
    for (const s of shapes) s.pts = s.pts.map(q => ({ x: q.x - x0, y: q.y - y0 }))
  }
  return shapes
}
