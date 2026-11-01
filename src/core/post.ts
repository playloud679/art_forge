// Docs: docs/modules/core/post.md
import type { Move, Toolpath } from './types'

/** [name|mode|prefix|int.dec|scale]; mode '#' prints only when changed, '@' always. */
export interface Fmt { mode: '#' | '@'; prefix: string; int: number; dec: number; scale: number }

export interface PostConfig {
  description: string
  extension: string
  units: 'MM' | 'INCH'
  eol: string
  lineStart: number
  lineInc: number
  formats: Record<string, Fmt>
  lists: Record<string, string[]>   // START, END, TOOLCHANGE
  moves: Record<string, string>     // RAPID_RATE_MOVE, FEED_RATE_MOVE, ...
}

const unquote = (v: string) => { const m = v.match(/^"(.*)"$/); return m ? m[1]! : v }

/** Expand [nn] character codes (e.g. [13][10], [34]) to their characters. */
const codes = (s: string) => s.replace(/\[(\d+)\]/g, (_, n) => String.fromCharCode(+n))

export function parseCon(text: string): PostConfig {
  const cfg: PostConfig = { description: '', extension: '', units: 'MM', eol: '\r\n', lineStart: 0, lineInc: 10, formats: {}, lists: {}, moves: {} }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith(';')) continue
    const eq = line.indexOf('=')
    if (eq < 0) continue
    const key = line.slice(0, eq).trim().toUpperCase(), val = line.slice(eq + 1).trim()
    if (key === 'FORMAT') {
      const m = val.match(/^\[(\w+)\|([#@])\|([^|]*)\|(\d+)\.(\d+)(?:\|([-\d.]+))?\]/)
      if (m) cfg.formats[m[1]!] = { mode: m[2] as '#' | '@', prefix: m[3]!.trim(), int: +m[4]!, dec: +m[5]!, scale: m[6] ? +m[6] : 1 }
    } else if (key === 'START' || key === 'END' || key === 'TOOLCHANGE') {
      (cfg.lists[key] ??= []).push(unquote(val))
    } else if (key === 'DESCRIPTION') cfg.description = unquote(val)
    else if (key === 'FILE_EXTENSION') cfg.extension = unquote(val).trim()
    else if (key === 'UNITS') cfg.units = val.toUpperCase().startsWith('INCH') ? 'INCH' : 'MM'
    else if (key === 'END_OF_LINE') cfg.eol = codes(unquote(val))
    else if (key === 'LINE_NUM_START') cfg.lineStart = +val
    else if (key === 'LINE_NUM_INCREMENT') cfg.lineInc = +val
    else if (key.endsWith('_MOVE')) cfg.moves[key] = unquote(val)
  }
  return cfg
}

export interface PostJob { fileName: string; xSize: number; ySize: number; zMaterial: number; safeZ: number }

export function runPost(cfg: PostConfig, paths: Toolpath[], job: PostJob): string {
  const k = cfg.units === 'INCH' ? 1 / 25.4 : 1
  const last: Record<string, string> = {}
  let lineNo = cfg.lineStart
  const out: string[] = []

  const fmt = (name: string, v: number): string | undefined => {
    const f = cfg.formats[name]
    if (!f) return undefined
    const num = Math.abs(v * f.scale)
    let s = num.toFixed(f.dec)
    if (f.int > 1) s = s.padStart(f.int + (f.dec ? f.dec + 1 : 0), '0')
    return f.prefix + (v * f.scale < 0 && +s !== 0 ? '-' : '') + s
  }

  /** Expand one template line against a variable bag. Returns undefined if it renders empty. */
  const expand = (tpl: string, vars: Record<string, number | string>): string => {
    let usedN = false
    const body = tpl.replace(/\[([A-Za-z]\w*)\]/g, (_, name: string) => {
      if (name === 'N') { usedN = true; return '\u0000N' }
      const v = vars[name]
      if (v === undefined) return ''
      if (typeof v === 'string') return v
      const f = cfg.formats[name]
      const text = fmt(name, v)
      if (text === undefined) return String(v)
      if (f!.mode === '#') { if (last[name] === text) return ''; last[name] = text }
      return text
    })
    const withNo = usedN ? body.replace('\u0000N', fmt('N', lineNo) ?? String(lineNo)) : body
    if (usedN) lineNo += cfg.lineInc
    return codes(withNo).replace(/ {2,}/g, ' ').trimEnd()
  }
  const emit = (tpl: string, vars: Record<string, number | string>) => out.push(expand(tpl, vars))

  const first = paths[0]
  const home = first?.moves[0]
  const base = (tp: Toolpath): Record<string, number | string> => ({
    S: tp.tool.spindle, F: tp.tool.feed * k, FP: tp.tool.plunge * k, FC: tp.tool.feed * k, T: tp.tool.number ?? 1,
    TOOLDESC: `${tp.tool.name} D${tp.tool.diameter}`, TOOLPATHNAME: tp.name, FILENAME: job.fileName,
    XSIZE: job.xSize * k, YSIZE: job.ySize * k, ZMATERIAL: job.zMaterial * k, SZ: job.safeZ * k,
    XH: (home?.x ?? 0) * k, YH: (home?.y ?? 0) * k, ZH: job.safeZ * k,
  })

  paths.forEach((tp, ti) => {
    const vars = base(tp)
    // The first toolpath opens the program; later ones only change tool when the tool actually differs.
    const prev = paths[ti - 1]
    if (ti === 0 || (tp.tool.number ?? 1) !== (prev!.tool.number ?? 1)) for (const l of cfg.lists[ti === 0 ? 'START' : 'TOOLCHANGE'] ?? []) emit(l, vars)
    let afterRapid = true
    for (const m of tp.moves as Move[]) {
      const v: Record<string, number | string> = { ...vars, X: m.x * k, Y: m.y * k, Z: m.z * k }
      let name: string
      if (m.kind === 'rapid') { name = cfg.moves['RAPID_RATE_MOVE'] ? 'RAPID_RATE_MOVE' : 'FEED_RATE_MOVE'; afterRapid = true }
      else if (m.kind === 'plunge' && cfg.moves['PLUNGE_RATE_MOVE']) { name = 'PLUNGE_RATE_MOVE'; v.F = tp.tool.plunge * k; afterRapid = true }
      else { name = afterRapid && cfg.moves['FIRST_FEED_RATE_MOVE'] ? 'FIRST_FEED_RATE_MOVE' : 'FEED_RATE_MOVE'; afterRapid = false }
      const tpl = cfg.moves[name]
      if (tpl) { const line = expand(tpl, v); if (line.trim()) out.push(line) }
    }
  })
  for (const l of cfg.lists['END'] ?? []) emit(l, base(paths[paths.length - 1] ?? ({ name: '', tool: { name: '', diameter: 0, spindle: 0, feed: 0, plunge: 0 }, moves: [] })))
  return out.join(cfg.eol) + cfg.eol
}
