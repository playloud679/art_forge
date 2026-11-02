// Docs: docs/modules/ui/project.md
import type { Doc } from '../core/doc'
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
const TYPES = (exts: string[]) => [{ description: 'Progetto ArtForge', accept: { 'application/json': exts } }]

export function mountProject(doc: Doc, ed: Editor, hooks: Hooks) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  let name = 'Senza titolo', handle: Handle | null = null
  const dlg = $<HTMLDialogElement>('dlg'), input = $<HTMLInputElement>('openfile')
  const status = (t: string) => ed.onStatus(t)

  // ---- title / unsaved marker ----
  function refreshTitle() {
    const t = `${doc.dirty ? '• ' : ''}${name}`
    document.title = `${t} — ArtForge`; $('docname').textContent = t; $('docname').title = handle ? name + FILE_EXT : 'Non ancora salvato su file'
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
      dlg.addEventListener('cancel', e => { e.preventDefault(); finish(buttons.length - 1) }, { once: true })   // Esc = the last button (Annulla / OK)
      dlg.showModal()
    })
  }

  /** Before anything that would discard the document: offer to save. Returns false if the user cancelled. */
  async function guard(): Promise<boolean> {
    if (!doc.dirty) return true
    const r = await ask(`«${name}» ha modifiche non salvate.`, ['Salva', 'Non salvare', 'Annulla'])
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
      await ask('Non è stato possibile salvare: ' + (err as Error).message, ['OK']); return false
    }
    doc.markSaved(); refreshTitle(); status(`Salvato: ${name}${FILE_EXT}`)
    return true
  }

  // ---- open / new ----
  async function loadFile(file: File, h: Handle | null) {
    const text = await file.text()
    try { doc.loadFileText(text) } catch (err) { await ask((err as Error).message, ['OK']); return }
    name = file.name.replace(EXT_RE, ''); handle = h
    ed.setTool('select'); hooks.afterLoad(); ed.fit(); refreshTitle()
    const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`
    status(`Aperto: ${file.name} — ${n(doc.shapes.length, 'figura', 'figure')}, ${n(doc.toolpaths.length, 'percorso', 'percorsi')}`)
  }
  async function open() {
    if (!(await guard())) return
    if (w.showOpenFilePicker) {
      try { const [h] = await w.showOpenFilePicker({ types: TYPES(FILE_OPEN_EXTS), multiple: false }); if (h) await loadFile(await h.getFile(), h) }
      catch (err) { if ((err as Error).name !== 'AbortError') await ask('Non è stato possibile aprire il file: ' + (err as Error).message, ['OK']) }
    } else input.click()
  }
  async function newDoc() {
    if (!(await guard())) return
    doc.reset(); name = 'Senza titolo'; handle = null
    ed.setTool('select'); hooks.afterLoad(); ed.fit(); refreshTitle(); status('Nuovo progetto')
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
    else status('Formato non riconosciuto: usa .afg (progetto), .dxf o .svg (disegno)')
  })
  addEventListener('beforeunload', e => { if (doc.dirty) { e.preventDefault(); e.returnValue = '' } })

  refreshTitle()
  return { save, open, newDoc, refreshTitle }
}
