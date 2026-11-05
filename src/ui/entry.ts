// Docs: docs/modules/ui/entry.md
/** One on-canvas number field (Fusion-style data entry) positioned in screen pixels. */
export interface EntryField { key: string; label: string; unit: string; value: number; x: number; y: number }

interface Hooks { onChange: () => void; onEnter: () => void; onEscape: () => void }
interface Box { wrap: HTMLElement; input: HTMLInputElement; last: string }

const fmt = (v: number) => String(+v.toFixed(3))
/** Clearance (screen px) kept between a field and the pointer / snapped point. */
const AVOID_PX = 28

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

  /**
   * Place the fields; `avoid` are screen points (the pointer, the snapped target) that a field must never cover:
   * a field that would come within AVOID_PX of one is pushed out by the shortest way.
   */
  show(fields: EntryField[], avoid: { x: number; y: number }[] = []) {
    if (fields.map(f => f.key).join() !== this.order.join()) this.rebuild(fields)
    // f.x/f.y are rendered pixels; with the interface zoom (--uiz) CSS lengths are scaled, so divide them back
    const z = +getComputedStyle(document.documentElement).getPropertyValue('--uiz') || 1
    for (const f of fields) {
      const b = this.boxes.get(f.key)!, txt = fmt(f.value)
      let x = f.x, y = f.y
      const w = b.wrap.offsetWidth * z, h = b.wrap.offsetHeight * z
      for (let pass = 0; pass < 2; pass++) for (const c of avoid) {
        const l = c.x - AVOID_PX - (x + w), r = c.x + AVOID_PX - x, u = c.y - AVOID_PX - (y + h), d = c.y + AVOID_PX - y
        if (l >= 0 || r <= 0 || u >= 0 || d <= 0) continue        // already clear of this point
        const m = Math.min(-l, r, -u, d)
        if (m === -l) x += l; else if (m === r) x += r; else if (m === -u) y += u; else y += d
      }
      b.wrap.style.left = `${Math.round(x / z)}px`; b.wrap.style.top = `${Math.round(y / z)}px`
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

  /** Start typing `ch` in the focused field (else the first one): replaces its live value and locks it. */
  typeInto(ch: string) {
    const b = this.boxes.get(this.order.find(k => this.boxes.get(k)!.input === document.activeElement) ?? this.order[0]!)
    if (!b) return
    b.input.focus({ preventScroll: true }); b.input.value = ch
    b.input.setSelectionRange(1, 1); b.input.dispatchEvent(new Event('input'))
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
