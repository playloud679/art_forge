// Docs: docs/modules/core/doc.md
import { assertFinite, clone, newId } from './ops'
import { DEFAULT_T, FILE_FORMAT, parseProject, serialize, type ProjectFile } from './file'
import type { Page, Shape, ToolpathDef } from './types'
export type { Page }


/**
 * Document state with snapshot-based undo/redo. Selection keeps click order (the last one is the alignment reference).
 * Every way in (`add`, `replaceSelected`, `addToolpath`, `replaceToolpath`, `load`) refuses points that are not finite
 * numbers (`ops.assertFinite`) before changing anything.
 */
export class Doc {
  shapes: Shape[] = []
  selection: number[] = []
  /** Colour given to newly added shapes (the current palette colour); empty = default black. */
  color = ''
  toolpaths: ToolpathDef[] = []
  tpSel: number[] = []
  page: Page = { w: 200, h: 150, t: DEFAULT_T }
  /** What the document looked like when it was last saved or loaded (selection excluded), to tell if there is unsaved work. */
  private savedKey = ''
  private undoStack: string[] = []
  private redoStack: string[] = []
  private listeners = new Set<() => void>()

  constructor() { this.savedKey = this.contentKey() }
  private contentKey() { return JSON.stringify({ s: this.shapes, t: this.toolpaths, p: this.page, c: this.color }) }
  get dirty() { return this.contentKey() !== this.savedKey }
  markSaved() { this.savedKey = this.contentKey() }

  /** The project as file text. */
  toFileText(): string { return serialize({ page: this.page, color: this.color, shapes: this.shapes, toolpaths: this.toolpaths }) }
  /** Replace everything with the content of a project file; undo history starts over. */
  loadFileText(text: string) { this.load(parseProject(text)) }
  load(p: ProjectFile) {
    assertFinite([...p.shapes, ...p.toolpaths.flatMap(t => t.source)])
    this.shapes = p.shapes; this.toolpaths = p.toolpaths; this.page = p.page; this.color = p.color
    this.selection = []; this.tpSel = []; this.undoStack = []; this.redoStack = []
    this.markSaved(); this.emit()
  }
  /** Empty document. */
  /** Empty document on `page` (default 200 × 150, origin bottom left); undo history starts over. */
  reset(page: Page = { w: 200, h: 150, t: DEFAULT_T }) { this.load({ format: FILE_FORMAT, version: 1, savedAt: '', page, color: '', shapes: [], toolpaths: [] }) }

  onChange(f: () => void) { this.listeners.add(f) }
  emit() { this.listeners.forEach(f => f()) }

  private snap() { return JSON.stringify({ s: this.shapes, sel: this.selection, tp: this.toolpaths, tsel: this.tpSel }) }
  private restore(j: string) { const o = JSON.parse(j); this.shapes = o.s; this.selection = o.sel; this.toolpaths = o.tp ?? []; this.tpSel = o.tsel ?? [] }

  /** Call before a mutation so it can be undone. */
  checkpoint() {
    this.undoStack.push(this.snap()); if (this.undoStack.length > 200) this.undoStack.shift()
    this.redoStack = []
  }
  /**
   * Run a mutation as one undo step, all or nothing: if `f` throws, the vectors, toolpaths, selections, page, colour and the
   * undo/redo history are put back as they were, and the error goes on to the caller. Returns what `f` returns.
   */
  change<T>(f: () => T): T {
    const before = this.snap(), page = this.page, color = this.color, undo = [...this.undoStack], redo = this.redoStack
    this.checkpoint()
    try { return f() } catch (e) {
      this.restore(before); this.page = page; this.color = color; this.undoStack = undo; this.redoStack = redo
      throw e
    }
  }
  undo() { const j = this.undoStack.pop(); if (!j) return; this.redoStack.push(this.snap()); this.restore(j); this.emit() }
  redo() { const j = this.redoStack.pop(); if (!j) return; this.undoStack.push(this.snap()); this.restore(j); this.emit() }

  get selectedPaths(): ToolpathDef[] { return this.tpSel.map(id => this.toolpaths.find(t => t.id === id)).filter((t): t is ToolpathDef => !!t) }
  addToolpath(t: ToolpathDef) { assertFinite(t.source); this.toolpaths.push(t); this.tpSel = [t.id] }
  replaceToolpath(t: ToolpathDef) { assertFinite(t.source); this.toolpaths = this.toolpaths.map(x => (x.id === t.id ? t : x)) }
  removeToolpaths(ids: number[]) { const set = new Set(ids); this.toolpaths = this.toolpaths.filter(t => !set.has(t.id)); this.tpSel = this.tpSel.filter(i => !set.has(i)) }
  /** Move one toolpath up (-1) or down (+1) in the list; the order is the machining order. */
  moveToolpath(id: number, dir: -1 | 1) {
    const i = this.toolpaths.findIndex(t => t.id === id), j = i + dir
    if (i < 0 || j < 0 || j >= this.toolpaths.length) return
    const a = [...this.toolpaths]; [a[i], a[j]] = [a[j]!, a[i]!]; this.toolpaths = a
  }

  get selected(): Shape[] { return this.selection.map(id => this.shapes.find(s => s.id === id)).filter((s): s is Shape => !!s) }

  /** Replace the selected shapes (by id) with `next`; extra ids are appended, missing ones are removed. */
  replaceSelected(next: Shape[]) {
    assertFinite(next)
    const ids = new Set(this.selection)
    const at = this.shapes.findIndex(s => ids.has(s.id))
    const kept = this.shapes.filter(s => !ids.has(s.id))
    kept.splice(at < 0 ? kept.length : Math.min(at, kept.length), 0, ...next)
    this.shapes = kept
    this.selection = next.map(s => s.id)
  }
  add(ss: Shape[], select = true) { assertFinite(ss); if (this.color) for (const s of ss) s.color ??= this.color; this.shapes.push(...ss); if (select) this.selection = ss.map(s => s.id) }
  remove(ids: number[]) { const set = new Set(ids); this.shapes = this.shapes.filter(s => !set.has(s.id)); this.selection = this.selection.filter(i => !set.has(i)) }
  /**
   * Internal clipboard: deep copies, kept outside the undo history and the file. After a copy each paste lands one
   * step (5, -5 mm) further from the originals, so repeated pastes do not stack; after a cut the first paste goes back in place.
   * The caller wraps cut/paste in checkpoint()/emit() like any other mutation.
   */
  private clip: Shape[] = []
  private pastes = 0
  get canPaste() { return this.clip.length > 0 }
  copy(): boolean { if (!this.selection.length) return false; this.clip = this.selected.map(s => clone(s)); this.pastes = 0; return true }
  cut(): boolean { if (!this.copy()) return false; this.remove([...this.selection]); this.pastes = -1; return true }
  paste(): boolean {
    if (!this.clip.length) return false
    const k = ++this.pastes
    this.add(this.clip.map(s => ({ ...clone(s, newId()), pts: s.pts.map(p => ({ x: p.x + 5 * k, y: p.y - 5 * k })) })))
    return true
  }
  duplicate(dx = 5, dy = -5) {
    const copies = this.selected.map(s => ({ ...clone(s, Math.random() * 1e9 | 0), pts: s.pts.map(p => ({ x: p.x + dx, y: p.y + dy })) }))
    this.add(copies)
  }
}
