// Docs: docs/modules/ui/series-panel.md
// Contextual panels for Sposta (while the move tool is on) and Serie (rectangular / circular arrays, opened by their icons).
import type { Doc } from '../core/doc'
import { bboxOf, centerOf, polarSeries, rectArray } from '../core/ops'
import type { Shape } from '../core/types'
import type { Editor, Tool } from './editor'

export function mountSeriesPanel(doc: Doc, ed: Editor) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const num = (id: string) => parseFloat($<HTMLInputElement>(id).value) || 0
  const setNum = (id: string, v: number) => { $<HTMLInputElement>(id).value = String(+v.toFixed(3)) }
  /** While Serie is open or the move tool is on, the editor shows the selection without handles and quotes. */
  const syncOp = () => { ed.secondaryOp = !$('arsec').hidden || ed.tool === 'move'; ed.render() }
  /** Show a contextual section on the Assistente tab, scrolled into view. */
  const reveal = (sec: HTMLDetailsElement) => {
    document.querySelector<HTMLButtonElement>('#tabs [data-t=assist]')?.click()
    sec.hidden = false; sec.open = true; sec.scrollIntoView({ block: 'nearest' })
  }

  // ---- Sposta: visible while the move tool is on ----
  const mv = $<HTMLDetailsElement>('mvsec')
  $('mcopies').addEventListener('input', () => { ed.moveCopies = Math.max(0, num('mcopies') | 0); ed.render() })
  $('mvgo').addEventListener('click', () => ed.moveBy(num('mvdx'), num('mvdy')))
  $('mvclose').addEventListener('click', () => ed.setTool('select'))

  // ---- Serie: rectangular or circular, dashed preview until «Crea serie» ----
  const ar = $<HTMLDetailsElement>('arsec'), type = $<HTMLSelectElement>('artype'), msg = $('armsg')
  /**
   * Radius = distance of the selection from the centre, filled in when the centre changes (until the user types one).
   * When the centre falls on the selection itself (a snap to its own centre) the copies would only spin in place, so the
   * radius starts at the selection's size instead.
   */
  let radiusTyped = false
  function fillRadius() {
    if (radiusTyped) return
    const b = bboxOf(doc.selected); if (!b) return
    const c = centerOf(b), d = Math.hypot(c.x - num('acx'), c.y - num('acy'))
    setNum('arad', d > 0.01 ? d : Math.max(b.x1 - b.x0, b.y1 - b.y0, 10))
  }
  const pickCentre = () => ed.pickPoint('Circular array: click the centre to repeat around (snaps to ends, centres, intersections); Esc = page centre', p => {
    setNum('acx', p.x); setNum('acy', p.y); fillRadius(); refresh()
  })
  /** What «Crea serie» would do: the original (moved to the radius, same ids) and the new copies; or why nothing. */
  function series(): { first: Shape[]; copies: Shape[] } | string {
    const s = doc.selected
    if (!s.length) return 'Select the vectors to repeat'
    if (type.value === 'rect') {
      const nx = Math.max(1, num('anx') | 0), ny = Math.max(1, num('any') | 0)
      return nx * ny > 1 ? { first: s, copies: rectArray(s, nx, ny, num('adx'), num('ady')) } : 'At least 2 columns or 2 rows are needed'
    }
    if (!(num('arad') > 0)) return 'Set the radius: the distance of the objects from the centre'
    return polarSeries(s, { x: num('acx'), y: num('acy') }, Math.max(2, num('apn') | 0), num('apd'), num('arad'), $<HTMLInputElement>('arot').checked)
  }
  function refresh() {
    if (ar.hidden) return
    $('arrect').hidden = type.value !== 'rect'; $('arpol').hidden = type.value === 'rect'
    if (type.value === 'polar') fillRadius()
    const r = series()
    // the preview shows the copies and, when the radius moves it, the original in its new place
    ed.preview = typeof r === 'string' ? [] : [...(r.first !== doc.selected ? r.first : []), ...r.copies]; ed.previewDims = []
    msg.textContent = typeof r === 'string' ? r : `${r.copies.length} copies`
    ed.render()
  }
  function open(t: 'rect' | 'polar') {
    type.value = t; radiusTyped = false
    reveal(ar); syncOp()
    // circular: the centre is asked on the drawing right away (around its own centre an object would only spin in place)
    if (t === 'polar') { setNum('acx', doc.page.w / 2); setNum('acy', doc.page.h / 2); pickCentre() }
    refresh()
  }
  function close() { ar.hidden = true; ed.preview = []; syncOp() }
  $('arrR').addEventListener('click', () => open('rect'))
  $('arrP').addEventListener('click', () => open('polar'))
  type.addEventListener('change', () => open(type.value as 'rect' | 'polar'))
  for (const id of ['anx', 'any', 'adx', 'ady', 'apn', 'apd', 'acx', 'acy', 'arot']) $(id).addEventListener('input', refresh)
  $('arad').addEventListener('input', () => { radiusTyped = true; refresh() })
  $('acpick').addEventListener('click', pickCentre)
  $('argo').addEventListener('click', () => {
    const r = series(); if (typeof r === 'string') { msg.textContent = r; return }
    close(); doc.checkpoint(); doc.replaceSelected([...r.first, ...r.copies]); doc.emit()
    ed.onStatus(`Array created: ${r.copies.length} copies`)
  })
  $('arclose').addEventListener('click', close)
  doc.onChange(refresh)    // the selection changed: preview the series of the new one

  return {
    /** Called on every tool change: the Sposta panel follows the move tool. */
    onTool(t: Tool) {
      if (t === 'move') reveal(mv); else mv.hidden = true
      syncOp()
    },
  }
}
