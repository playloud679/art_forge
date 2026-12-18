// Docs: docs/modules/ui/text-panel.md
import type { Doc } from '../core/doc'
import { parseFont, textShapes, type Font } from '../core/font'
import { bboxOf } from '../core/ops'
import type { Shape } from '../core/types'
import type { Editor } from './editor'
// Built-in font, so text works in every browser without a file: a Latin subset of Liberation Sans 2.1.5,
// renamed (SIL OFL 1.1, src/assets/fonts/OFL.txt; how it is made: docs/modules/ui/text-panel.md).
import sansUrl from '../assets/fonts/sans.ttf?inline'

// Local Font Access API (Chrome / Edge): the computer's installed fonts, after the user allows it.
interface LocalFont { family: string; fullName: string; postscriptName: string; style: string; blob(): Promise<Blob> }
const w = window as unknown as { queryLocalFonts?: () => Promise<LocalFont[]> }

/**
 * The «Text» section: text typed by the user turned into closed vectors with a TrueType font.
 * While the section is shown, the text is previewed dashed on the page and follows every field as it changes;
 * «Insert text» adds exactly what is previewed. `show(on)` is called by the shell when the section opens or closes.
 */
export function mountTextPanel(doc: Doc, ed: Editor) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const sel = $<HTMLSelectElement>('tfont'), msg = $('tmsg'), file = $<HTMLInputElement>('tfile')
  const say = (t: string) => { msg.textContent = t }
  // option value → font: parsed lazily, the first time it is used
  const fonts = new Map<string, { load: () => Promise<ArrayBuffer>; font?: Font }>()

  function addOption(value: string, label: string, load: () => Promise<ArrayBuffer>, select = false) {
    if (!fonts.has(value)) {
      fonts.set(value, { load })
      const o = document.createElement('option'); o.value = value; o.textContent = label; sel.append(o)
    }
    if (select) sel.value = value
  }
  const num = (id: string) => parseFloat($<HTMLInputElement>(id).value)
  let shown = false, seq = 0

  /** The text as the fields describe it, placed with its centre at X, Y; or the reason there is nothing to show. */
  async function build(): Promise<Shape[] | string> {
    const text = $<HTMLTextAreaElement>('ttext').value
    if (!text.trim()) return 'Type the text to insert'
    const entry = fonts.get(sel.value); if (!entry) return 'Choose a font'
    try { entry.font ??= parseFont(await entry.load()) }
    catch (e) { return `${sel.selectedOptions[0]?.textContent}: ${(e as Error).message}` }
    const h = num('th'), x = num('tx'), y = num('ty')
    if (!(h > 0)) return 'The height must be positive'
    if (!isFinite(x) || !isFinite(y)) return 'Give the centre X and Y'
    const shapes = textShapes(entry.font, text, { height: h, spacing: num('tsp') || 0, align: $<HTMLSelectElement>('talign').value as 'left' | 'center' | 'right' })
    const b = bboxOf(shapes)
    if (!b) return 'None of these characters is in the chosen font'
    const dx = x - (b.x0 + b.x1) / 2, dy = y - (b.y0 + b.y1) / 2
    for (const s of shapes) s.pts = s.pts.map(q => ({ x: q.x + dx, y: q.y + dy }))
    return shapes
  }
  const size = (s: Shape[]) => { const b = bboxOf(s)!; return `${(b.x1 - b.x0).toFixed(1)} × ${(b.y1 - b.y0).toFixed(1)} mm` }

  /** Redraw the dashed preview; a slower, older build (a font still loading) never overwrites a newer one. */
  async function refresh() {
    if (!shown) return
    const n = ++seq, r = await build()
    if (n !== seq || !shown) return
    ed.preview = typeof r === 'string' ? [] : r; ed.previewDims = []; ed.render()
    say(typeof r === 'string' ? r : `Preview: ${size(r)}`)
  }
  for (const id of ['ttext', 'th', 'tsp', 'tx', 'ty']) $(id).addEventListener('input', refresh)
  for (const id of ['tfont', 'talign']) $(id).addEventListener('change', refresh)

  /** Installed fonts, one per family (its regular style when there is one). */
  async function loadSystem(): Promise<boolean> {
    if (!w.queryLocalFonts) { say('This browser gives no access to the computer’s fonts: use «Open…» with a .ttf file.'); return false }
    let list: LocalFont[]
    try { list = await w.queryLocalFonts() } catch { say('Access to the fonts denied: use «Open…» with a .ttf file.'); return false }
    const byFamily = new Map<string, LocalFont>()
    for (const f of list) { const cur = byFamily.get(f.family); if (!cur || /^(regular|normal|roman|book)$/i.test(f.style)) byFamily.set(f.family, f) }
    const fams = [...byFamily.values()].sort((a, b) => a.family.localeCompare(b.family))
    for (const f of fams) addOption('sys:' + f.postscriptName, f.family, async () => (await f.blob()).arrayBuffer())
    say(`${fams.length} computer fonts added to the list. .otf fonts with CFF outlines are not supported.`)
    return fams.length > 0
  }

  // a data: URL → bytes, without fetch (works from file:// too)
  addOption('builtin:sans', 'Sans (built-in)', async () => Uint8Array.from(atob(sansUrl.slice(sansUrl.indexOf(',') + 1)), c => c.charCodeAt(0)).buffer, true)
  $('tsys').hidden = !w.queryLocalFonts
  $('tsys').addEventListener('click', () => { loadSystem() })
  $('topen').addEventListener('click', () => file.click())
  file.addEventListener('change', async () => {
    const f = file.files?.[0]; file.value = ''; if (!f) return
    const buf = await f.arrayBuffer()
    try { const font = parseFont(buf); addOption('file:' + f.name, f.name.replace(/\.(ttf|ttc)$/i, ''), async () => buf, true); fonts.get('file:' + f.name)!.font = font; say(`Font loaded: ${f.name}`); refresh() }
    catch (e) { say((e as Error).message) }
  })

  $('tins').addEventListener('click', async () => {
    seq++                                  // a refresh still running must not redraw the preview after the insert
    const r = await build()
    if (typeof r === 'string') return say(r)
    doc.checkpoint(); doc.add(r); doc.emit()
    say(`Text inserted: ${r.length} vector${r.length === 1 ? '' : 's'}, ${size(r)}`)
  })

  return {
    show(on: boolean) {
      shown = on; seq++
      if (on) {
        // a new centre defaults to the middle of the page
        for (const [id, v] of [['tx', doc.page.w / 2], ['ty', doc.page.h / 2]] as const) if (!$<HTMLInputElement>(id).value) $<HTMLInputElement>(id).value = String(v)
        refresh()
      } else { ed.preview = []; ed.previewDims = []; say(''); ed.render() }
    },
  }
}
