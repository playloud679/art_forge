// Docs: docs/modules/ui/api.md
// Post-processors by file name: the ones written for ArtForge (src/postp/*.con, bundled into the page so it also runs from
// file://) plus the user's own .con files (ArtCAM post-processor format), imported once and kept in localStorage.
import { isPost, parseCon } from '../core/post'

const BUNDLED = Object.fromEntries(Object.entries(
  import.meta.glob('../postp/*.{con,CON}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>,
).map(([k, v]) => [k.split('/').pop()!, v]))
const KEY = 'artforge.posts'

/** The post-processor chosen when nothing else is: ISO G-code in mm with the XY plane set (G17), straight moves. */
export const DEFAULT_POST = 'gcode_g17_mm.con'
/** Bundled posts that were renamed: the old name still finds the new post (scripts keep working). */
export const RENAMED: Record<string, string> = { 'gcode_arc_mm.con': 'gcode_g17_mm.con' }
/** Imported posts by file name (they win over a bundled post of the same name). */
let user: Record<string, string> = {}
try { user = JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { /* not available: none */ }
/** Every post's text by file name; rebuilt on import/removal, so read it at use time. */
export let postTexts: Record<string, string> = { ...BUNDLED, ...user }
/** Called after an import or a removal (the G-code panel refills its list). */
export const postsChanged: (() => void)[] = []

export const isUserPost = (name: string) => name in user

/**
 * The file name of a post asked for by name, with or without `.con`, any case; undefined = DEFAULT_POST. A bundled post's
 * old name (RENAMED) finds the new one unless an imported post has that name. Undefined when there is none.
 */
export function postFile(name?: string): string | undefined {
  if (name === undefined) return DEFAULT_POST
  const is = (n: string) => n.toLowerCase() === name.toLowerCase() || n.replace(/\.con$/i, '').toLowerCase() === name.toLowerCase()
  return Object.keys(postTexts).find(is) ?? Object.entries(RENAMED).find(([old]) => is(old))?.[1]
}
/** Post names (file names), sorted. */
export const postNames = () => Object.keys(postTexts).sort((a, b) => a.localeCompare(b))

/** False when the browser could not store it (it stays for this session). */
function store(): boolean {
  postTexts = { ...BUNDLED, ...user }
  for (const f of postsChanged) f()
  try { localStorage.setItem(KEY, JSON.stringify(user)); return true } catch { return false }
}

/** Import a .con text under `name` (`.con` added if missing). Throws if it is not a post-processor. Returns the file name. */
export function addPost(name: string, text: string): { name: string; stored: boolean } {
  const n = /\.con$/i.test(name) ? name : name + '.con'
  if (!isPost(parseCon(text))) throw new Error(`${n} is not an ArtCAM post-processor (no RAPID_RATE_MOVE / FEED_RATE_MOVE)`)
  user[n] = text
  return { name: n, stored: store() }
}

/** Remove an imported post (bundled ones stay). False when `name` is not an imported post. */
export function removePost(name: string): boolean {
  if (!isUserPost(name)) return false
  delete user[name]; store(); return true
}
