// Docs: docs/modules/ui/units.md
// Feed unit shown in the UI: mm/s (default) or mm/min. Documents, toolpaths and G-code always keep mm/min.
const KEY = 'artforge.feedUnit'
let perSec = true
try { perSec = localStorage.getItem(KEY) !== 'min' } catch { /* not available: mm/s */ }

export const feedUnit = {
  get perSec() { return perSec },
  get label() { return perSec ? 'mm/s' : 'mm/min' },
  /** Choose the unit (remembered in this browser). */
  set(ps: boolean) { perSec = ps; try { localStorage.setItem(KEY, ps ? 's' : 'min') } catch { /* not remembered */ } },
  /** A feed in mm/min as the number shown (mm/s with one decimal). */
  show(mmMin: number) { return perSec ? +(mmMin / 60).toFixed(1) : Math.round(mmMin) },
  /** A number typed by the user back to mm/min. */
  read(v: number) { return perSec ? v * 60 : v },
  /** A feed in mm/min as text with its unit, e.g. «15,5 mm/s». */
  text(mmMin: number) { return `${feedUnit.show(mmMin).toLocaleString('en-GB')} ${feedUnit.label}` },
}
