// Docs: docs/modules/ui/text-panel.md
import type { Doc } from '../core/doc'
import { parseFont, textShapes, type Font } from '../core/font'
import { bboxOf } from '../core/ops'
import type { Editor } from './editor'
// Built-in font, so text works in every browser without a file: a Latin subset of Liberation Sans 2.1.5,
// renamed (SIL OFL 1.1, src/assets/fonts/OFL.txt; how it is made: docs/modules/ui/text-panel.md).
import sansUrl from '../assets/fonts/sans.ttf?inline'

// Local Font Access API (Chrome / Edge): the computer's installed fonts, after the user allows it.
interface LocalFont { family: string; fullName: string; postscriptName: string; style: string; blob(): Promise<Blob> }
const w = window as unknown as { queryLocalFonts?: () => Promise<LocalFont[]> }

/** The «Testo» section: text typed by the user turned into closed vectors with a TrueType font. */
export function mountTextPanel(doc: Doc) {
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
    try { const font = parseFont(buf); addOption('file:' + f.name, f.name.replace(/\.(ttf|ttc)$/i, ''), async () => buf, true); fonts.get('file:' + f.name)!.font = font; say(`Font loaded: ${f.name}`) }
    catch (e) { say((e as Error).message) }
  })

  $('tins').addEventListener('click', async () => {
    const text = $<HTMLTextAreaElement>('ttext').value
    if (!text.trim()) return say('Type the text to insert')
    const entry = fonts.get(sel.value); if (!entry) return
    try { entry.font ??= parseFont(await entry.load()) }
    catch (e) { return say(`${sel.selectedOptions[0]?.textContent}: ${(e as Error).message}`) }
    const h = parseFloat($<HTMLInputElement>('th').value)
    if (!(h > 0)) return say('The height must be positive')
    const shapes = textShapes(entry.font, text, { height: h, spacing: parseFloat($<HTMLInputElement>('tsp').value) || 0, align: $<HTMLSelectElement>('talign').value as 'left' | 'center' | 'right' })
    const b = bboxOf(shapes)
    if (!b) return say('None of these characters is in the chosen font')
    // centred on the page
    const dx = doc.page.w / 2 - (b.x0 + b.x1) / 2, dy = doc.page.h / 2 - (b.y0 + b.y1) / 2
    for (const s of shapes) s.pts = s.pts.map(q => ({ x: q.x + dx, y: q.y + dy }))
    doc.checkpoint(); doc.add(shapes); doc.emit()
    say(`Text inserted: ${shapes.length} vector${shapes.length === 1 ? '' : 's'}, ${(b.x1 - b.x0).toFixed(1)} × ${(b.y1 - b.y0).toFixed(1)} mm`)
  })
}
