// Docs: docs/modules/core/file.md
import { newId, reserveIds } from './ops'
import type { MultiMode, OpKind, OpParams, Page, Poly, Shape, ToolpathDef } from './types'

export const FILE_FORMAT = 'art_forge'
/** Earlier name of the app: its project files still open. */
export const LEGACY_FORMATS = ['artcraft']
export const FILE_VERSION = 1
/** Project files are .afg (ArtForge); the old .acf/.acr (ArtCraft) are also accepted when opening. */
export const FILE_EXT = '.afg'
export const FILE_OPEN_EXTS = ['.afg', '.acf', '.acr']
/** Material thickness in mm for new projects and for files written before 0.6.0. */
export const DEFAULT_T = 18

export interface ProjectFile {
  format: typeof FILE_FORMAT
  version: number
  savedAt: string
  page: Page
  /** Colour given to new shapes (empty = black). */
  color: string
  shapes: Shape[]
  toolpaths: ToolpathDef[]
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const pos = (v: unknown, d: number) => (isNum(v) && v > 0 ? v : d)
/** Every toolpath kind and every way of combining vectors (`MultiMode`), in the order shown to the user. */
export const KINDS: OpKind[] = ['profile-out', 'profile-in', 'profile-on', 'pocket', 'drill', 'vcarve']
export const MULTI: MultiMode[] = ['auto', 'separate', 'intersect', 'union', 'evenodd', 'areas']

export function serialize(p: Omit<ProjectFile, 'format' | 'version' | 'savedAt'>): string {
  const f: ProjectFile = { format: FILE_FORMAT, version: FILE_VERSION, savedAt: new Date().toISOString(), ...p }
  return JSON.stringify(f)
}

function cleanShape(o: any): Shape | null {
  if (!o || !Array.isArray(o.pts)) return null
  const pts: Poly = o.pts.filter((q: any) => q && isNum(q.x) && isNum(q.y)).map((q: any) => ({ x: q.x, y: q.y }))
  if (pts.length < 2) return null
  const s: Shape = { id: isNum(o.id) ? o.id : -1, pts, closed: !!o.closed && pts.length >= 3 }
  if (typeof o.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(o.color)) s.color = o.color
  return s
}

const opt = (v: unknown) => (isNum(v) && v > 0 ? v : undefined)

function cleanParams(o: any): OpParams {
  const t = o?.tool ?? {}
  return {
    kind: KINDS.includes(o?.kind) ? o.kind : 'profile-out',
    tool: {
      name: typeof t.name === 'string' ? t.name : '', diameter: pos(t.diameter, 6), spindle: pos(t.spindle, 12000), feed: pos(t.feed, 1000), plunge: pos(t.plunge, 300),
      // shape, flutes and V angle: from the tool library (0.12.0), absent in older files (= flat end mill)
      ...(['flat', 'ball', 'vbit', 'drill'].includes(t.shape) ? { shape: t.shape } : {}), ...(Number.isInteger(t.flutes) && t.flutes > 0 ? { flutes: t.flutes } : {}),
      ...(isNum(t.angle) && t.angle > 0 && t.angle < 180 ? { angle: t.angle } : {}),
    },
    depth: pos(o?.depth, 3), passDepth: pos(o?.passDepth, 3), safeZ: isNum(o?.safeZ) ? o.safeZ : 5, stepover: pos(o?.stepover, 0.4),
    multi: MULTI.includes(o?.multi) ? o.multi : undefined,
    areas: Array.isArray(o?.areas) ? o.areas.filter((i: unknown) => Number.isInteger(i) && (i as number) >= 0) : undefined,
    // ramp and tabs: optional, absent in files written before 0.4.0 (= plunge, no tabs)
    ramp: opt(o?.ramp), tabs: Number.isInteger(o?.tabs) && o.tabs > 0 ? o.tabs : undefined, tabWidth: opt(o?.tabWidth), tabHeight: opt(o?.tabHeight),
    // overcut below the depth (0.23.0): optional, absent before (= exactly the depth)
    overcut: opt(o?.overcut),
    // direction and allowance: optional, absent before 0.8.0 (= climb, no allowance)
    dir: o?.dir === 'conv' ? 'conv' : undefined, allowance: opt(o?.allowance),
    finishDir: o?.finishDir === 'conv' || o?.finishDir === 'climb' ? o.finishDir : undefined, springPass: o?.springPass === true ? true : undefined,
    // V-carve (0.11.0): bit angle within (0°, 180°), contour step
    vAngle: isNum(o?.vAngle) && o.vAngle > 0 && o.vAngle < 180 ? o.vAngle : undefined, vStep: opt(o?.vStep),
  }
}

/**
 * Read and validate a project file. Anything unusable (not JSON, wrong format, newer version) throws an Error with a message
 * for the user; damaged shapes are dropped instead of breaking the whole file.
 */
export function parseProject(text: string): ProjectFile {
  let o: any
  try { o = JSON.parse(text) } catch { throw new Error('The file is not an ArtForge project (it cannot be read).') }
  if (!o || (o.format !== FILE_FORMAT && !LEGACY_FORMATS.includes(o.format))) throw new Error('The file is not an ArtForge project.')
  if (!isNum(o.version) || o.version > FILE_VERSION) throw new Error('The file was made with a newer version of ArtForge.')

  const shapes = (Array.isArray(o.shapes) ? o.shapes : []).map(cleanShape).filter((s: Shape | null): s is Shape => !!s)
  const toolpaths: ToolpathDef[] = (Array.isArray(o.toolpaths) ? o.toolpaths : []).flatMap((t: any) => {
    if (!t || typeof t !== 'object') return []
    const source = (Array.isArray(t.source) ? t.source : []).map(cleanShape).filter((s: Shape | null): s is Shape => !!s)
    if (!source.length) return []
    return [{ id: isNum(t.id) ? t.id : -1, name: typeof t.name === 'string' && t.name ? t.name : 'Toolpath', params: cleanParams(t.params), source, visible: t.visible !== false }]
  })

  // unique ids everywhere, and the id counter moved past the largest one in the file
  const all = [...shapes, ...toolpaths, ...toolpaths.flatMap(t => t.source)]
  reserveIds(Math.max(0, ...all.map(x => x.id)))
  const seen = new Set<number>()
  for (const s of shapes) { if (s.id < 0 || seen.has(s.id)) s.id = newId(); seen.add(s.id) }
  const seenT = new Set<number>()
  for (const t of toolpaths) { if (t.id < 0 || seenT.has(t.id)) t.id = newId(); seenT.add(t.id) }

  return {
    format: FILE_FORMAT, version: o.version, savedAt: typeof o.savedAt === 'string' ? o.savedAt : '',
    page: {
      w: pos(o.page?.w, 200), h: pos(o.page?.h, 150), t: pos(o.page?.t, DEFAULT_T),
      // machine zero: kept only when not the default (bottom-left corner, top of the material)
      ...(['br', 'tl', 'tr', 'c'].includes(o.page?.xy) ? { xy: o.page.xy } : {}), ...(o.page?.z0 === 'bottom' ? { z0: 'bottom' as const } : {}),
      ...(typeof o.page?.mat === 'string' && /^[a-z]{1,20}$/.test(o.page.mat) ? { mat: o.page.mat } : {}),
    },
    color: typeof o.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(o.color) ? o.color : '',
    shapes, toolpaths,
  }
}
