// Docs: docs/modules/ui/project.md
import type { Doc, Page } from '../core/doc'
import type { OriginXY } from '../core/types'
import { FILE_EXT, FILE_OPEN_EXTS } from '../core/file'

/** File name without a project (or .json) extension. */
const EXT_RE = new RegExp(`(${[...FILE_OPEN_EXTS, '.json'].map(e => e.replace('.', '\\.')).join('|')})$`, 'i')
import type { Editor } from './editor'

interface Hooks {
  /** Called after a project was loaded or the document was reset, so the rest of the UI can refresh. */
  afterLoad(): void
  /** A .dxf or .svg drawing dropped on the window. */
  importDrawing(name: string, text: string): void
}

// File System Access API (Chrome / Edge): real "Save" that overwrites the same file. Elsewhere we fall back to download / <input>.
type Handle = { name: string; getFile(): Promise<File>; createWritable(): Promise<{ write(d: string): Promise<void>; close(): Promise<void> }> }
const w = window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<Handle>; showOpenFilePicker?: (o: unknown) => Promise<Handle[]> }
const TYPES = (exts: string[]) => [{ description: 'ArtForge project', accept: { 'application/json': exts } }]

export function mountProject(doc: Doc, ed: Editor, hooks: Hooks) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  let name = 'Untitled', handle: Handle | null = null
  const dlg = $<HTMLDialogElement>('dlg'), input = $<HTMLInputElement>('openfile')
  const status = (t: string) => ed.onStatus(t)

  // ---- title / unsaved marker ----
  function refreshTitle() {
    const t = `${doc.dirty ? '• ' : ''}${name}`
    document.title = `${t} — ArtForge`; $('docname').textContent = t; $('docname').title = handle ? name + FILE_EXT : 'Not saved to a file yet'
  }
  let timer = 0
  doc.onChange(() => { clearTimeout(timer); timer = window.setTimeout(refreshTitle, 250) })

  // ---- in-page dialog (the browser's own confirm() blocks and cannot be styled) ----
  function ask(message: string, buttons: string[]): Promise<number> {
    return new Promise(res => {
      $('dlgmsg').textContent = message
      const row = $('dlgbtns'); row.replaceChildren(); row.style.gridTemplateColumns = `repeat(${buttons.length},1fr)`
      let done = false
      const finish = (i: number) => { if (done) return; done = true; dlg.close(); res(i) }
      buttons.forEach((t, i) => { const b = document.createElement('button'); b.className = i === 0 ? 'pri' : 'b'; b.textContent = t; b.addEventListener('click', () => finish(i)); row.append(b) })
      dlg.addEventListener('cancel', e => { e.preventDefault(); finish(buttons.length - 1) }, { once: true })   // Esc = the last button (Cancel / OK)
      dlg.showModal()
    })
  }

  /** Before anything that would discard the document: offer to save. Returns false if the user cancelled. */
  async function guard(): Promise<boolean> {
    if (!doc.dirty) return true
    const r = await ask(`«${name}» has unsaved changes.`, ['Save', 'Don’t save', 'Cancel'])
    if (r === 2) return false
    if (r === 0) return save()
    return true
  }

  // ---- save ----
  async function save(saveAs = false): Promise<boolean> {
    const text = doc.toFileText()
    try {
      if (w.showSaveFilePicker) {
        const h = !saveAs && handle ? handle : await w.showSaveFilePicker({ suggestedName: name + FILE_EXT, types: TYPES([FILE_EXT]) })
        const out = await h.createWritable(); await out.write(text); await out.close()
        handle = h; name = h.name.replace(EXT_RE, '')
      } else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name + FILE_EXT; a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 1000)
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return false     // the user closed the file chooser
      await ask('Could not save: ' + (err as Error).message, ['OK']); return false
    }
    doc.markSaved(); refreshTitle(); status(`Saved: ${name}${FILE_EXT}`)
    return true
  }

  // ---- open / new ----
  async function loadFile(file: File, h: Handle | null) {
    const text = await file.text()
    try { doc.loadFileText(text) } catch (err) { await ask((err as Error).message, ['OK']); return }
    name = file.name.replace(EXT_RE, ''); handle = h
    ed.setTool('select'); hooks.afterLoad(); ed.fit(); refreshTitle()
    const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`
    status(`Opened: ${file.name} — ${n(doc.shapes.length, 'shape', 'shapes')}, ${n(doc.toolpaths.length, 'toolpath', 'toolpaths')}`)
  }
  async function open() {
    if (!(await guard())) return
    if (w.showOpenFilePicker) {
      try { const [h] = await w.showOpenFilePicker({ types: TYPES(FILE_OPEN_EXTS), multiple: false }); if (h) await loadFile(await h.getFile(), h) }
      catch (err) { if ((err as Error).name !== 'AbortError') await ask('Could not open the file: ' + (err as Error).message, ['OK']) }
    } else input.click()
  }
  // «New» asks the material size and the job origin (corners or centre of the sheet), starting from the current page
  const ORG: [OriginXY, number, number, string][] = [['tl', 0, 0, 'Top left'], ['tr', 1, 0, 'Top right'], ['c', .5, .5, 'Centre'], ['bl', 0, 1, 'Bottom left'], ['br', 1, 1, 'Bottom right']]
  function askPage(cur: Page): Promise<Page | null> {
    const nd = $<HTMLDialogElement>('newdlg'), svg = $('norg'), num = (id: string) => $<HTMLInputElement>(id).valueAsNumber
    let xy: OriginXY = cur.xy ?? 'bl'
    $<HTMLInputElement>('nw').value = String(cur.w); $<HTMLInputElement>('nh').value = String(cur.h); $<HTMLInputElement>('nt').value = String(cur.t)
    $<HTMLSelectElement>('nz0').value = cur.z0 ?? 'top'
    const draw = () => {      // the sheet in proportion, a dot at each possible origin
      const w = num('nw') > 0 ? num('nw') : 1, h = num('nh') > 0 ? num('nh') : 1, k = Math.min(200 / w, 100 / h)
      const x0 = 120 - w * k / 2, y0 = 65 - h * k / 2
      const r = $('nrect'); r.setAttribute('x', String(x0)); r.setAttribute('y', String(y0)); r.setAttribute('width', String(w * k)); r.setAttribute('height', String(h * k))
      svg.querySelectorAll('circle').forEach(c => c.remove())
      for (const [o, fx, fy, label] of ORG) {
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
        c.setAttribute('cx', String(x0 + fx * w * k)); c.setAttribute('cy', String(y0 + fy * h * k)); c.setAttribute('r', '7')
        c.setAttribute('role', 'radio'); c.setAttribute('aria-checked', String(o === xy)); c.classList.toggle('on', o === xy)
        c.innerHTML = `<title>${label}</title>`; c.addEventListener('click', () => { xy = o; draw() }); svg.append(c)
      }
      $('nxy').textContent = 'Origin: ' + ORG.find(x => x[0] === xy)![3]
    }
    draw()
    return new Promise(res => {
      const ac = new AbortController(), end = (p: Page | null) => { ac.abort(); nd.close(); res(p) }
      for (const id of ['nw', 'nh']) $(id).addEventListener('input', draw, { signal: ac.signal })
      $('nno').addEventListener('click', () => end(null), { signal: ac.signal })
      nd.addEventListener('cancel', e => { e.preventDefault(); end(null) }, { signal: ac.signal })
      nd.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); $('nok').click() } }, { signal: ac.signal })
      $('nok').addEventListener('click', () => {
        const w = num('nw'), h = num('nh'), t = num('nt')
        if (!(w > 0 && h > 0 && t > 0)) return status('New project: width, height and thickness must be greater than 0')
        const z0 = $<HTMLSelectElement>('nz0').value
        end({ w, h, t, ...(xy !== 'bl' ? { xy } : {}), ...(z0 === 'bottom' ? { z0: 'bottom' as const } : {}), ...(cur.mat ? { mat: cur.mat } : {}) })
      }, { signal: ac.signal })
      nd.showModal(); $<HTMLInputElement>('nw').select()
    })
  }
  async function newDoc() {
    if (!(await guard())) return
    const page = await askPage(doc.page); if (!page) return
    doc.reset(page); name = 'Untitled'; handle = null
    ed.setTool('select'); hooks.afterLoad(); ed.fit(); refreshTitle(); status('New project')
  }

  input.addEventListener('change', async () => { const f = input.files?.[0]; input.value = ''; if (f) await loadFile(f, null) })
  document.querySelectorAll<HTMLElement>('[data-act]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.act; if (a === 'new') newDoc(); else if (a === 'open') open(); else if (a === 'save') save(); else if (a === 'saveas') save(true)
  }))

  // ---- shortcuts, drag and drop, leaving the page ----
  addEventListener('keydown', e => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return
    const k = e.key.toLowerCase()
    if (k === 's') { e.preventDefault(); save(e.shiftKey) } else if (k === 'o') { e.preventDefault(); open() }
  }, true)
  addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() })
  addEventListener('drop', async e => {
    const f = e.dataTransfer?.files[0]; if (!f) return
    e.preventDefault()
    const lower = f.name.toLowerCase()
    if (FILE_OPEN_EXTS.some(x => lower.endsWith(x))) { if (await guard()) await loadFile(f, null) }
    else if (lower.endsWith('.dxf') || lower.endsWith('.svg')) hooks.importDrawing(f.name, await f.text())
    else status('Unknown format: use .afg (project), .dxf or .svg (drawing)')
  })
  addEventListener('beforeunload', e => { if (doc.dirty) { e.preventDefault(); e.returnValue = '' } })

  refreshTitle()
  return { save, open, newDoc, refreshTitle }
}
