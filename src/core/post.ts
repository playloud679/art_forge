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

/**
 * `pause`: change tools by hand — stop and wait for the operator at every tool change, even when the post has a TOOLCHANGE block.
 * `dwell`: seconds to wait after the spindle starts (default DEFAULT_DWELL; 0 = no wait). Posts write it with `G4[DWELL]`
 * (`[DWELL]` = `P<seconds>`; a line using it is left out when the dwell is 0).
 * `parkZ`: the home / park height, in machine coordinates, written as `[ZH]` (ArtCAM's home Z): the program goes up there at
 * the start, before a tool change and before the last move home. Absent = `safeZ` (as before 0.22.0).
 */
export interface PostJob { fileName: string; xSize: number; ySize: number; zMaterial: number; safeZ: number; pause?: boolean; dwell?: number; parkZ?: number }

/** Park height above the material surface (mm): high enough to clear clamps and to reach the tool. */
export const DEFAULT_PARK_Z = 20

/** Seconds the spindle gets to reach its speed before the first cut and after every tool change. */
export const DEFAULT_DWELL = 3

/** True when the text is a usable post-processor: it says how to write at least a rapid or a feed move. */
export const isPost = (cfg: PostConfig) => !!(cfg.moves['RAPID_RATE_MOVE'] || cfg.moves['FEED_RATE_MOVE'])
/** True when the post writes ISO G-code (rapids are G0/G00), so M0/M5/M3 and (comments) are understood. */
export const isGcode = (cfg: PostConfig) => /G0?0(?!\d)/i.test(cfg.moves['RAPID_RATE_MOVE'] ?? '')
/** Text safe inside a G-code (comment): ASCII, no parentheses or brackets. */
const plain = (s: string) => s.replace(/Ø/g, 'D').replace(/°/g, 'DEG').replace(/[^\x20-\x7e]|[()[\]]/g, '').trim()

/** How many tool changes `runPost` makes, and how many of them stop for the operator (see `runPost`). */
export function toolChanges(cfg: PostConfig, paths: Toolpath[], pause = false): { changes: number; pauses: number } {
  let changes = 0
  for (let i = 1; i < paths.length; i++) if ((paths[i]!.tool.number ?? 1) !== (paths[i - 1]!.tool.number ?? 1)) changes++
  const manual = isGcode(cfg) && (pause || !cfg.lists['TOOLCHANGE']?.length)
  return { changes, pauses: manual ? changes : 0 }
}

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
  const dwell = Math.max(0, job.dwell ?? DEFAULT_DWELL), park = Math.max(job.safeZ, job.parkZ ?? job.safeZ)
  // A move identical to the line before it (e.g. the last retract to Z, then the END block's G0[ZH] to the same Z) does
  // nothing: leave it out, and give its line number back so the numbering stays continuous.
  const MOVE = /^(?:G0?[0-3](?!\d)|[XYZ][-+\d.]|P[UD]-?\d)/i                 // G-code moves, HPGL pen up/down
  const bare = (l: string) => l.replace(/^N\d+\s*/i, '')
  const put = (line: string) => {
    if (out.length && MOVE.test(bare(line)) && bare(line) === bare(out[out.length - 1]!)) { if (/^N\d/i.test(line)) lineNo -= cfg.lineInc; return }
    out.push(line)
  }
  const emit = (tpl: string, vars: Record<string, number | string>) => { if (dwell > 0 || !tpl.includes('[DWELL]')) put(expand(tpl, vars)) }

  const first = paths[0]
  const home = first?.moves[0]
  const base = (tp: Toolpath): Record<string, number | string> => ({
    S: tp.tool.spindle, F: tp.tool.feed * k, FP: tp.tool.plunge * k, FC: tp.tool.feed * k, T: tp.tool.number ?? 1,
    TOOLDESC: plain(`${tp.tool.name} D${tp.tool.diameter}`), TOOLPATHNAME: tp.name, FILENAME: job.fileName,
    XSIZE: job.xSize * k, YSIZE: job.ySize * k, ZMATERIAL: job.zMaterial * k, SZ: job.safeZ * k,
    XH: (home?.x ?? 0) * k, YH: (home?.y ?? 0) * k, ZH: park * k, DWELL: `P${+dwell.toFixed(2)}`,
  })

  // Manual tool change: with `job.pause`, or when the post has no TOOLCHANGE block (otherwise the change would be silently
  // lost and the job would go on with the wrong tool and speed). Only for G-code posts, which understand M0/M5/M3.
  const manual = toolChanges(cfg, paths, job.pause).pauses > 0
  const numbered = /\[N\]/.test(cfg.moves['RAPID_RATE_MOVE'] ?? '')
  const raw = (s: string) => out.push(expand((numbered ? '[N]' : '') + s, {}))
  const toolLabel = (tp: Toolpath) => { const nm = plain(tp.tool.name), d = `D${tp.tool.diameter}`; return `T${tp.tool.number ?? 1} ${nm}${nm.includes(d) ? '' : ' ' + d}` }

  paths.forEach((tp, ti) => {
    const vars = base(tp)
    // The first toolpath opens the program; later ones only change tool when the tool actually differs.
    const prev = paths[ti - 1]
    if (ti === 0) {
      for (const l of cfg.lists['START'] ?? []) emit(l, vars)
      if (manual) raw(`(TOOL ${toolLabel(tp)})`)
    } else if ((tp.tool.number ?? 1) !== (prev!.tool.number ?? 1)) {
      if (manual) {
        // up to the park height, spindle off, wait for the operator (cycle start resumes), spindle on at the new speed, let it spin up
        const end = prev!.moves[prev!.moves.length - 1]
        const up = cfg.moves['RAPID_RATE_MOVE']
        delete last['Z']                                   // write Z even if already there: the operator's hands go near the tool
        if (up && end) { const l = expand(up, { ...vars, X: end.x * k, Y: end.y * k, Z: park * k }); if (l.trim()) put(l) }
        raw('M5')
        raw(`(TOOL CHANGE: FIT ${toolLabel(tp)} - ZERO Z - RESUME)`)
        raw('M0')
        raw(`S${Math.round(tp.tool.spindle)}M3`)
        if (dwell > 0) raw(`G4P${+dwell.toFixed(2)}`)
      } else for (const l of cfg.lists['TOOLCHANGE'] ?? []) emit(l, vars)
    }
    let afterRapid = true
    for (const m of tp.moves as Move[]) {
      const v: Record<string, number | string> = { ...vars, X: m.x * k, Y: m.y * k, Z: m.z * k }
      let name: string
      if (m.kind === 'rapid') { name = cfg.moves['RAPID_RATE_MOVE'] ? 'RAPID_RATE_MOVE' : 'FEED_RATE_MOVE'; afterRapid = true }
      else if (m.kind === 'plunge' && cfg.moves['PLUNGE_RATE_MOVE']) { name = 'PLUNGE_RATE_MOVE'; v.F = tp.tool.plunge * k; afterRapid = true }
      else { name = afterRapid && cfg.moves['FIRST_FEED_RATE_MOVE'] ? 'FIRST_FEED_RATE_MOVE' : 'FEED_RATE_MOVE'; afterRapid = false }
      const tpl = cfg.moves[name]
      if (tpl) { const line = expand(tpl, v); if (line.trim()) put(line) }
    }
  })
  for (const l of cfg.lists['END'] ?? []) emit(l, base(paths[paths.length - 1] ?? ({ name: '', tool: { name: '', diameter: 0, spindle: 0, feed: 0, plunge: 0 }, moves: [] })))
  return out.join(cfg.eol) + cfg.eol
}
