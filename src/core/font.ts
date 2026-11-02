// Docs: docs/modules/core/font.md
// Minimal TrueType reader (glyf outlines, cmap 4/12, composite glyphs) and text layout into closed vectors. No hinting, no kerning.
import { mk } from './ops'
import type { Poly, Pt, Shape } from './types'

export interface Font {
  unitsPerEm: number
  ascender: number
  descender: number
  lineGap: number
  /** Glyph index for a code point (0 = missing). */
  glyphIndex(cp: number): number
  advance(g: number): number
  /** Outline of a glyph in font units: contours of on/off-curve points (TrueType quadratic). */
  outline(g: number): { x: number; y: number; on: boolean }[][]
}

/** Parse a TrueType font (.ttf) or the first font of a collection (.ttc). Throws with a message for the user otherwise. */
export function parseFont(buf: ArrayBuffer): Font {
  const v = new DataView(buf)
  const u16 = (o: number) => v.getUint16(o), i16 = (o: number) => v.getInt16(o), u32 = (o: number) => v.getUint32(o)
  const tag = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3))
  if (buf.byteLength < 12) throw new Error('Il file non è un font.')
  let base = 0
  if (tag(0) === 'ttcf') base = u32(12)
  const sig = tag(base)
  if (sig === 'OTTO') throw new Error('Font OpenType con contorni CFF: non supportato, scegli un font TrueType (.ttf).')
  if (u32(base) !== 0x00010000 && sig !== 'true') throw new Error('Il file non è un font TrueType.')
  const tables: Record<string, number> = {}
  for (let i = 0, n = u16(base + 4); i < n; i++) { const r = base + 12 + i * 16; tables[tag(r)] = u32(r + 8) }
  for (const t of ['head', 'hhea', 'maxp', 'hmtx', 'loca', 'glyf', 'cmap']) if (tables[t] === undefined) {
    throw new Error(t === 'glyf' ? 'Font senza contorni TrueType: non supportato, scegli un font .ttf.' : `Font incompleto (manca la tabella ${t}).`)
  }
  const head = tables.head!, hhea = tables.hhea!, hmtx = tables.hmtx!, loca = tables.loca!, glyf = tables.glyf!
  const numGlyphs = u16(tables.maxp! + 4), longLoca = i16(head + 50) === 1, nMetrics = u16(hhea + 34)
  const locaAt = (g: number) => longLoca ? u32(loca + g * 4) : u16(loca + g * 2) * 2

  // cmap: Windows Unicode full (3,10) format 12, else BMP (3,1 or 0,x) format 4
  let fmt12 = -1, fmt4 = -1
  const cmap = tables.cmap!
  for (let i = 0, n = u16(cmap + 2); i < n; i++) {
    const r = cmap + 4 + i * 8, pid = u16(r), eid = u16(r + 2), off = cmap + u32(r + 4), f = u16(off)
    if (f === 12 && (pid === 0 || (pid === 3 && eid === 10))) fmt12 = off
    if (f === 4 && (pid === 0 || (pid === 3 && eid === 1))) fmt4 = off
  }
  if (fmt12 < 0 && fmt4 < 0) throw new Error('Font senza mappa dei caratteri Unicode.')
  const glyphIndex = (cp: number): number => {
    if (fmt12 >= 0) {
      for (let i = 0, n = u32(fmt12 + 12); i < n; i++) {
        const r = fmt12 + 16 + i * 12, s = u32(r), e = u32(r + 4)
        if (cp >= s && cp <= e) return u32(r + 8) + cp - s
      }
      return 0
    }
    if (cp > 0xffff) return 0
    const seg2 = u16(fmt4 + 6), ends = fmt4 + 14, starts = ends + seg2 + 2, deltas = starts + seg2, ranges = deltas + seg2
    for (let i = 0; i < seg2; i += 2) {
      if (cp > u16(ends + i)) continue
      if (cp < u16(starts + i)) return 0
      const ro = u16(ranges + i)
      if (!ro) return (cp + u16(deltas + i)) & 0xffff
      const g = u16(ranges + i + ro + (cp - u16(starts + i)) * 2)
      return g ? (g + u16(deltas + i)) & 0xffff : 0
    }
    return 0
  }

  type P = { x: number; y: number; on: boolean }
  const outline = (g: number, depth = 0): P[][] => {
    if (g < 0 || g >= numGlyphs || depth > 8) return []
    const o = glyf + locaAt(g)
    if (locaAt(g + 1) <= locaAt(g)) return []          // empty glyph (space)
    const nc = i16(o)
    if (nc >= 0) {
      const ends: number[] = []
      for (let i = 0; i < nc; i++) ends.push(u16(o + 10 + i * 2))
      const n = nc ? ends[nc - 1]! + 1 : 0
      let p = o + 10 + nc * 2; p += 2 + u16(p)            // skip the instructions
      const flags: number[] = []
      while (flags.length < n) { const f = v.getUint8(p++); flags.push(f); if (f & 8) { let r = v.getUint8(p++); while (r--) flags.push(f) } }
      const coord = (short: number, same: number) => {
        const out: number[] = []; let c = 0
        for (const f of flags) {
          if (f & short) { const d = v.getUint8(p++); c += f & same ? d : -d }
          else if (!(f & same)) { c += i16(p); p += 2 }
          out.push(c)
        }
        return out
      }
      const xs = coord(2, 16), ys = coord(4, 32)
      const res: P[][] = []; let s = 0
      for (const e of ends) { const c: P[] = []; for (let i = s; i <= e; i++) c.push({ x: xs[i]!, y: ys[i]!, on: !!(flags[i]! & 1) }); res.push(c); s = e + 1 }
      return res
    }
    // composite: components placed by x/y offsets, with an optional scale or 2×2 matrix
    const res: P[][] = []
    let p = o + 10, more = true
    while (more) {
      const fl = u16(p), gi = u16(p + 2); p += 4
      let dx = 0, dy = 0
      if (fl & 1) { dx = i16(p); dy = i16(p + 2); p += 4 } else { dx = v.getInt8(p); dy = v.getInt8(p + 1); p += 2 }
      if (!(fl & 2)) { dx = 0; dy = 0 }                    // point-matched placement: not supported, placed at the origin
      let a = 1, b = 0, c = 0, d = 1
      const f2 = (q: number) => i16(q) / 16384
      if (fl & 8) { a = d = f2(p); p += 2 } else if (fl & 0x40) { a = f2(p); d = f2(p + 2); p += 4 } else if (fl & 0x80) { a = f2(p); b = f2(p + 2); c = f2(p + 4); d = f2(p + 6); p += 8 }
      for (const ct of outline(gi, depth + 1)) res.push(ct.map(q => ({ x: a * q.x + c * q.y + dx, y: b * q.x + d * q.y + dy, on: q.on })))
      more = !!(fl & 0x20)
    }
    return res
  }

  return {
    unitsPerEm: u16(head + 18), ascender: i16(hhea + 4), descender: i16(hhea + 6), lineGap: i16(hhea + 8),
    glyphIndex, outline: g => outline(g),
    advance: g => u16(hmtx + Math.min(g, nMetrics - 1) * 4),
  }
}

/** A TrueType contour as a polyline: implied on-curve midpoints between off-curve points, quadratics cut into chords about `chord` units long. */
export function flattenContour(c: { x: number; y: number; on: boolean }[], chord: number): Poly {
  const n = c.length
  if (n < 2) return []
  // start on an on-curve point (or the midpoint of two off-curve ones)
  let k = c.findIndex(q => q.on)
  const pts = k < 0 ? [{ x: (c[0]!.x + c[n - 1]!.x) / 2, y: (c[0]!.y + c[n - 1]!.y) / 2, on: true }, ...c] : [...c.slice(k), ...c.slice(0, k)]
  const out: Pt[] = [{ x: pts[0]!.x, y: pts[0]!.y }]
  let cur: Pt = out[0]!
  const m = pts.length
  for (let i = 1; i <= m; i++) {
    const q = pts[i % m]!
    if (q.on) { if (i < m) out.push({ x: q.x, y: q.y }); cur = q; continue }
    const nx = pts[(i + 1) % m]!, end = nx.on ? nx : { x: (q.x + nx.x) / 2, y: (q.y + nx.y) / 2 }
    const steps = Math.max(2, Math.min(32, Math.ceil((Math.hypot(q.x - cur.x, q.y - cur.y) + Math.hypot(end.x - q.x, end.y - q.y)) / chord)))
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, u = 1 - t
      out.push({ x: u * u * cur.x + 2 * u * t * q.x + t * t * end.x, y: u * u * cur.y + 2 * u * t * q.y + t * t * end.y })
    }
    cur = end
    if (nx.on) i++                                        // that on-curve point is already the end of this curve
  }
  // the walk ends back on the start point
  const a = out[0]!, b = out[out.length - 1]!
  if (out.length > 1 && Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9) out.pop()
  return out
}

const signedArea = (p: Poly) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]!; return s + a.x * b.y - b.x * a.y }, 0) / 2
const inside = (q: Pt, poly: Poly) => {
  let r = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!
    if ((a.y > q.y) !== (b.y > q.y) && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) r = !r
  }
  return r
}

export interface TextOpts {
  /** Height of the capital letters in mm (measured on «H»). */
  height: number
  /** Extra space between letters, mm. */
  spacing?: number
  /** Line spacing as a multiple of the font's own. */
  lineSpacing?: number
  align?: 'left' | 'center' | 'right'
}

/**
 * Text as closed vectors in mm, the first line's baseline at y = 0 starting at x = 0 (lines go down). Outer contours come out
 * counter-clockwise and holes clockwise (by nesting, whatever the font's own convention). Characters missing from the font are skipped.
 */
export function textShapes(font: Font, text: string, o: TextOpts): Shape[] {
  const gH = font.glyphIndex(0x48), capUnits = gH ? Math.max(...font.outline(gH).flat().map(q => q.y), 0) : 0
  const k = o.height / (capUnits > 0 ? capUnits : font.unitsPerEm * 0.7)
  const chord = 0.25 / k, lineH = (font.ascender - font.descender + font.lineGap) * k * (o.lineSpacing ?? 1)
  const lines = text.split(/\r?\n/), widths: number[] = [], shapes: Shape[][] = []
  lines.forEach((line, li) => {
    let x = 0
    const row: Shape[] = []
    for (const ch of line) {
      const g = font.glyphIndex(ch.codePointAt(0)!)
      if (!g && ch !== ' ') continue
      const polys = font.outline(g).map(c => flattenContour(c, chord).map(q => ({ x: x + q.x * k, y: -li * lineH + q.y * k }))).filter(p => p.length >= 3)
      for (const p of polys) {
        const depth = polys.filter(other => other !== p && inside(p[0]!, other)).length
        const ccw = depth % 2 === 0
        row.push(mk((signedArea(p) > 0) === ccw ? p : [...p].reverse(), true))
      }
      x += font.advance(g) * k + (o.spacing ?? 0)
    }
    widths.push(Math.max(0, x - (o.spacing ?? 0))); shapes.push(row)
  })
  const W = Math.max(0, ...widths)
  return shapes.flatMap((row, i) => {
    const dx = o.align === 'center' ? (W - widths[i]!) / 2 : o.align === 'right' ? W - widths[i]! : 0
    return dx ? row.map(s => ({ ...s, pts: s.pts.map(q => ({ x: q.x + dx, y: q.y })) })) : row
  })
}
