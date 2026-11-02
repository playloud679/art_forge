// Docs: docs/modules/ui/text-panel.md
import type { Doc } from '../core/doc'
import { parseFont, textShapes, type Font } from '../core/font'
import { bboxOf } from '../core/ops'
import type { Editor } from './editor'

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
    if (!w.queryLocalFonts) { say('Questo browser non dà accesso ai font del computer: usa «Apri…» con un file .ttf.'); return false }
    let list: LocalFont[]
    try { list = await w.queryLocalFonts() } catch { say('Accesso ai font negato: usa «Apri…» con un file .ttf.'); return false }
    const byFamily = new Map<string, LocalFont>()
    for (const f of list) { const cur = byFamily.get(f.family); if (!cur || /^(regular|normal|roman|book)$/i.test(f.style)) byFamily.set(f.family, f) }
    const fams = [...byFamily.values()].sort((a, b) => a.family.localeCompare(b.family))
    for (const f of fams) addOption('sys:' + f.postscriptName, f.family, async () => (await f.blob()).arrayBuffer())
    if (!sel.value) sel.value = [...fonts.keys()].find(k => /^sys:Arial/i.test(k)) ?? (fams[0] ? 'sys:' + fams[0].postscriptName : '')
    say(`${fams.length} font del computer. I font .otf con contorni CFF non sono supportati.`)
    return fams.length > 0
  }

  $('tsys').hidden = !w.queryLocalFonts
  $('tsys').addEventListener('click', () => { loadSystem() })
  $('topen').addEventListener('click', () => file.click())
  file.addEventListener('change', async () => {
    const f = file.files?.[0]; file.value = ''; if (!f) return
    const buf = await f.arrayBuffer()
    try { const font = parseFont(buf); addOption('file:' + f.name, f.name.replace(/\.(ttf|ttc)$/i, ''), async () => buf, true); fonts.get('file:' + f.name)!.font = font; say(`Font caricato: ${f.name}`) }
    catch (e) { say((e as Error).message) }
  })

  $('tins').addEventListener('click', async () => {
    const text = $<HTMLTextAreaElement>('ttext').value
    if (!text.trim()) return say('Scrivi il testo da inserire')
    if (!sel.value && !(w.queryLocalFonts && await loadSystem())) return say('Scegli un font: «Sistema» o «Apri…» un file .ttf')
    const entry = fonts.get(sel.value); if (!entry) return
    try { entry.font ??= parseFont(await entry.load()) }
    catch (e) { return say(`${sel.selectedOptions[0]?.textContent}: ${(e as Error).message}`) }
    const h = parseFloat($<HTMLInputElement>('th').value)
    if (!(h > 0)) return say('L’altezza deve essere positiva')
    const shapes = textShapes(entry.font, text, { height: h, spacing: parseFloat($<HTMLInputElement>('tsp').value) || 0, align: $<HTMLSelectElement>('talign').value as 'left' | 'center' | 'right' })
    const b = bboxOf(shapes)
    if (!b) return say('Nessuno di questi caratteri è nel font scelto')
    // centred on the page
    const dx = doc.page.w / 2 - (b.x0 + b.x1) / 2, dy = doc.page.h / 2 - (b.y0 + b.y1) / 2
    for (const s of shapes) s.pts = s.pts.map(q => ({ x: q.x + dx, y: q.y + dy }))
    doc.checkpoint(); doc.add(shapes); doc.emit()
    say(`Testo inserito: ${shapes.length} vettori, ${(b.x1 - b.x0).toFixed(1)} × ${(b.y1 - b.y0).toFixed(1)} mm`)
  })
}
