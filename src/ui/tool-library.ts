// Docs: docs/modules/ui/tool-library.md
// The tool library inside the Toolpaths panel: shape first, then material; every size of that shape listed with the
// cutting data computed for the material and the machine. A click puts the tool and its data into the toolpath form.
import type { Doc } from '../core/doc'
import { cutData, DEFAULT_MACHINE, defaultStickout, LIBRARY, MATERIALS, materialById, SHAPE_LABEL, type CutData, type Machine } from '../core/tools'
import type { Tool, ToolShape } from '../core/types'
import { icon } from './icons'
import { feedUnit } from './units'

const MACHINE_KEY = 'artforge.machine'
const fmt = (n: number) => n.toLocaleString('en-GB')

/** The machine profile: the user's, not the project's, so it is remembered in this browser (`artforge.machine`). */
export function loadMachine(): Machine {
  try { return { ...DEFAULT_MACHINE, ...JSON.parse(localStorage.getItem(MACHINE_KEY) ?? '{}') } } catch { return { ...DEFAULT_MACHINE } }
}
/** Called after the profile changes (panel fields, `artforge.machine()`), so every panel shows the stored values. */
export const machineChanged: (() => void)[] = []
export function saveMachine(m: Machine) {
  try { localStorage.setItem(MACHINE_KEY, JSON.stringify(m)) } catch { /* not remembered */ }
  for (const f of machineChanged) f()
}
/** Forget the stored profile: back to DEFAULT_MACHINE (and the default spin-up wait and park height). */
export function resetMachine() {
  try { localStorage.removeItem(MACHINE_KEY) } catch { /* nothing stored */ }
  for (const f of machineChanged) f()
}

export function mountToolLibrary(doc: Doc, apply: (t: Tool, c: CutData) => void, current: () => { name: string; shape?: ToolShape; depth: number }) {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const box = $('tlib'), list = $('tllist'), mat = $<HTMLSelectElement>('tlmat'), shapes = $('tlshape')
  let shape: ToolShape = 'flat'

  // the machine's limits are the user's, not the project's: remembered in this browser
  let machine = loadMachine()
  const mIds: ['rpmMin' | 'rpmMax' | 'feedMax', string][] = [['rpmMin', 'mrmin'], ['rpmMax', 'mrmax'], ['feedMax', 'mfmax']]
  const showMachine = () => { machine = loadMachine(); for (const [k, id] of mIds) $<HTMLInputElement>(id).value = String(machine[k]); $<HTMLSelectElement>('mlight').value = machine.light ? '1' : '' }
  machineChanged.push(() => { showMachine(); render() })
  for (const [k, id] of mIds) {
    const el = $<HTMLInputElement>(id); el.value = String(machine[k])
    el.addEventListener('change', () => {
      machine = loadMachine()                                   // the G-code panel may have changed other fields
      const v = parseFloat(el.value); if (v > 0) machine[k] = v; else el.value = String(machine[k])
      if (machine.rpmMin > machine.rpmMax) [machine.rpmMin, machine.rpmMax] = [machine.rpmMax, machine.rpmMin]
      saveMachine(machine)                                      // listeners refresh the fields and the list
    })
  }

  const lightSel = $<HTMLSelectElement>('mlight')
  lightSel.value = machine.light ? '1' : ''
  lightSel.addEventListener('change', () => { machine = { ...loadMachine(), light: lightSel.value === '1' }; if (!machine.light) delete machine.light; saveMachine(machine) })

  for (const m of MATERIALS) { const o = document.createElement('option'); o.value = m.id; o.textContent = m.name; mat.append(o) }
  $('tlstick').addEventListener('input', () => render())
  // the material belongs to the project (saved with it, next to the thickness)
  mat.addEventListener('change', () => { doc.page = { ...doc.page, mat: mat.value }; doc.emit() })

  for (const s of Object.keys(SHAPE_LABEL) as ToolShape[]) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'op'; b.dataset.s = s; b.title = `${SHAPE_LABEL[s]} cutters`
    b.setAttribute('role', 'radio'); b.innerHTML = icon('tool-' + s, 22) + `<span>${SHAPE_LABEL[s]}</span>`
    b.addEventListener('click', () => { shape = s; render() }); shapes.append(b)
  }

  function render() {
    if (box.hidden) return
    const m = materialById(doc.page.mat), cur = current()
    mat.value = m.id
    shapes.querySelectorAll<HTMLButtonElement>('.op').forEach(b => { const on = b.dataset.s === shape; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)) })
    $('tlunit').textContent = `rpm · ${feedUnit.label}`
    list.replaceChildren()
    const stick = parseFloat($<HTMLInputElement>('tlstick').value) || undefined
    for (const t of LIBRARY.filter(x => x.shape === shape)) {
      // the cutter sticks out at least as far as it has to go down (plus 1 mm), whatever is typed
      const L = Math.max(stick ?? defaultStickout(t.diameter), cur.depth + 1), c = cutData(t, m, machine, L)
      const row = document.createElement('div'); row.className = 'tprow' + (t.name === cur.name ? ' sel' : ''); row.setAttribute('role', 'option')
      row.title = `${t.name} in ${m.name}: ${fmt(c.spindle)} rpm, feed ${feedUnit.text(c.feed)}, plunge ${feedUnit.text(c.plunge)}, pass ${fmt(c.pass)} mm` + (c.xyStep ? `, trochoidal: ${fmt(c.xyStep)} mm per turn at full cutting length (${fmt(t.fluteLen ?? 0)} mm)` : '') +
        (t.shape === 'drill' ? '' : `\nEstimated deflection ${c.deflection.toFixed(3)} mm with ${fmt(L)} mm stickout` + (c.limited ? ' — pass/feed reduced to keep it within 0.02 mm' : ''))
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = t.name
      const v = document.createElement('span'); v.className = 'tlv'; v.textContent = `${c.limited ? '⇣ ' : ''}${fmt(c.spindle)} · ${fmt(feedUnit.show(c.feed))}`
      row.append(nm, v)
      row.addEventListener('click', () => { apply({ ...t }, c); render() })
      list.append(row)
    }
  }

  return {
    /** Show or hide the library; it opens on the shape of the tool being edited. */
    toggle() {
      box.hidden = !box.hidden
      const s = current().shape; if (s) shape = s
      render()
      if (!box.hidden) box.scrollIntoView({ block: 'nearest' })
    },
    render,
  }
}
