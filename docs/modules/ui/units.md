# ui/units

**Source:** `src/ui/units.ts` · **Tests:** none (browser check)

`feedUnit` — the unit feeds are shown and typed in: **mm/s** (default) or mm/min, remembered in `localStorage` `artforge.feedUnit`. Only the UI converts: toolpaths, project files, the library's `core/tools.cutData` and the G-code always use mm/min.

- `show(mmMin)` → the number shown (mm/s with one decimal, so a round trip can differ by up to 3 mm/min); `read(v)` → mm/min; `text(mmMin)` → «15,5 mm/s»; `label`, `perSec`, `set(perSec)`.

Used by `ui/paths-panel` (the Avanz. / Tuffo fields, the «mm/s ↔ mm/min» selector next to «Utensile», messages, the rapid rate note) and `ui/tool-library` (list, header, tooltips).

**Depends on:** nothing.
