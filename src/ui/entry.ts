// Docs: docs/modules/ui/entry.md
/** One on-canvas number field (Fusion-style data entry) positioned in screen pixels. */
export interface EntryField { key: string; label: string; unit: string; value: number; x: number; y: number }

interface Hooks { onChange: () => void; onEnter: () => void; onEscape: () => void }
interface Box { wrap: HTMLElement; input: HTMLInputElement; last: string }

const fmt = (v: number) => String(+v.toFixed(3))

/**
 * Floating inputs that follow the geometry being drawn. Values track the mouse until the user types one:
 * that field becomes "locked" and keeps the typed number while the others stay free. Tab moves between fields.
 */
export class DataEntry {
  locks: Record<string, number | undefined> = {}
  private host: HTMLElement
  private boxes = new Map<string, Box>()
  private order: string[] = []

  constructor(parent: HTMLElement, private hooks: Hooks) {
    this.host = document.createElement('div'); this.host.className = 'entry'; parent.append(this.host)
  }

  owns(el: EventTarget | null) { return el instanceof Node && this.host.contains(el) }
  get focused() { return this.owns(document.activeElement) }
  get active() { return this.order.length > 0 }

  show(fields: EntryField[]) {
    if (fields.map(f => f.key).join() !== this.order.join()) this.rebuild(fields)
    for (const f of fields) {
      const b = this.boxes.get(f.key)!, txt = fmt(f.value)
      b.wrap.style.left = `${Math.round(f.x)}px`; b.wrap.style.top = `${Math.round(f.y)}px`
      const locked = this.locks[f.key] !== undefined
      b.wrap.classList.toggle('lock', locked)
      b.input.placeholder = txt
      // a field the user has not typed in keeps following the mouse; a cleared one shows the live value as placeholder
      if (!locked && b.input.value === b.last) { b.input.value = txt; b.last = txt }
    }
  }

  private rebuild(fields: EntryField[]) {
    this.host.replaceChildren(); this.boxes.clear(); this.order = fields.map(f => f.key)
    for (const f of fields) {
      const wrap = document.createElement('div'); wrap.className = 'ef'
      const lab = document.createElement('span'); lab.textContent = f.label
      const input = document.createElement('input'); input.type = 'text'; input.inputMode = 'decimal'; input.autocomplete = 'off'; input.spellcheck = false
      input.setAttribute('aria-label', f.label)
      const unit = document.createElement('span'); unit.textContent = f.unit; unit.className = 'u'
      wrap.append(lab, input, unit); this.host.append(wrap)
      const box: Box = { wrap, input, last: '' }; this.boxes.set(f.key, box)
      input.addEventListener('focus', () => input.select())
      input.addEventListener('input', () => {
        const v = parseFloat(input.value.replace(',', '.'))
        if (input.value.trim() === '' || Number.isNaN(v)) delete this.locks[f.key]; else this.locks[f.key] = v
        this.hooks.onChange()
      })
      input.addEventListener('keydown', e => {
        if (e.key === 'Tab') { e.preventDefault(); this.cycle(f.key, e.shiftKey ? -1 : 1) }
        else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); this.hooks.onEnter() }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.hooks.onEscape() }
        // the first digit typed over a live (untouched) value replaces it, even if the mouse moved since it was selected
        else if (/^[0-9.,\-]$/.test(e.key) && this.locks[f.key] === undefined && input.value === box.last) input.value = ''
      })
    }
  }

  private cycle(from: string, dir: 1 | -1) {
    const i = this.order.indexOf(from), next = this.order[(i + dir + this.order.length) % this.order.length]
    this.boxes.get(next!)?.input.focus({ preventScroll: true })
  }

  focusFirst() { const k = this.order[0]; if (k) this.boxes.get(k)?.input.focus({ preventScroll: true }) }

  /** Forget typed values; every field goes back to following the mouse. */
  clearLocks() { this.locks = {}; for (const b of this.boxes.values()) { b.input.value = ''; b.last = '' } }

  hide() {
    if (this.order.length) { this.host.replaceChildren(); this.boxes.clear(); this.order = [] }
    this.locks = {}
    if (this.focused) (document.activeElement as HTMLElement).blur()
  }
}
