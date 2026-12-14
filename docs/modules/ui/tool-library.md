# ui/tool-library

**Source:** `src/ui/tool-library.ts` · **Tests:** `tests/machine.test.ts` (the profile store: merge, reset, change listeners); the panel is checked in the browser; the data in `tests/tools.test.ts`

`mountToolLibrary(doc, apply, current)` → `{ toggle, render }` — the «Library…» box in the Toolpaths panel's Tool section (not a database dialog):

1. **Shape** — four buttons (Flat, Ball, V-bit, Drill); opens on the shape of the tool being edited.
2. **Material** — the project's material (`doc.page.mat`, saved with the project); **Stickout** — the stickout from the collet used by the deflection limit (empty = 3 × Ø, at least 5 mm); never less than the toolpath's total depth + 1 mm (`current().depth`), since the tool must reach that deep — the list refreshes when the depth changes.
3. **Sizes** of that shape, each with spindle speed and feed computed by `core/tools.cutData` for the material and the machine (tooltip: plunge, depth per pass, the XY step at full cutting length and the estimated deflection; «⇣» marks values reduced to keep the deflection within 0.02 mm). A click calls `apply(tool, data)`; the current tool is highlighted.
4. **The machine's limits** (min/max rpm, max feed) and **Frame** (`#mlight`: Rigid, or Light = `machine.light`, × 0.5 pass and feed) — the user's, remembered in `localStorage` `artforge.machine`.

`loadMachine()` / `saveMachine(m)`: the machine profile (`core/tools.Machine`: limits, and `dwell` / `parkZ` for the G-code) shared with the G-code section of `ui/paths-panel` and with `ui/api`; each field is read fresh before a change is saved, so the two panels never overwrite each other's fields. `resetMachine()` forgets the stored profile (back to `DEFAULT_MACHINE`). `machineChanged` listeners run after every save or reset: the library and the G-code fields refresh, so a change from `artforge.machine()` shows at once.

Feeds are shown in the unit chosen in the panel (`ui/units`).

**Depends on:** `core/tools`, `core/doc`, `ui/icons`, `ui/units`.
