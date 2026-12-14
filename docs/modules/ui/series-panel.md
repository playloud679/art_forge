# ui/series-panel

**Source:** `src/ui/series-panel.ts` · **Tests:** none (browser check; the geometry is `core/ops` `move`, `rectArray`, `polarSeries`, tested in `tests/ops.test.ts`)

`mountSeriesPanel(doc, ed)` → `{ onTool }` — contextual panels of the Assistant tab, shown only when needed (so they work the same from the compact toolbar):

- **Move** (`#mvsec`): visible while the move tool is on (`onTool`, called by `main.ts` on every tool change). ΔX / ΔY + «Move by ΔX, ΔY» (`ed.moveBy`, the tool stays on), «Copies» → `ed.moveCopies` (0 = move, N = a series of N copies), «Close» = back to select. The hint explains the two-click move on the drawing.
- **Array** (`#arsec`): opened by the Rettangolare / Circolare buttons of *Selection → Array* (`#arrR`, `#arrP`, also in the compact toolbar). Type select; rectangular: columns, rows, Δx, Δy; circular: N (original included), degrees, centre Cx/Cy, **Radius** (distance of the items from the centre: filled with the current distance whenever the centre changes — or with the selection's size when the centre falls on the selection itself — until the user types one; the original is moved to it) and **Rotate** (copies follow the circle, or stay upright), via `core/ops.polarSeries` — opening the circular series asks for the centre on the drawing at once (`ed.pickPoint`, snaps on; Esc keeps the page centre), because around its own centre an object would only spin in place; «Click…» picks it again, the fields can be typed. Dashed preview (`ed.preview`) refreshed on every input and selection change; «Create array» adds the copies (one undo step, originals and copies selected) and closes; «Close» clears the preview.

While Serie is open or the move tool is on, `ed.secondaryOp` hides the selection's handles and quotes (`syncOp`).

**Depends on:** `core/ops`, `core/doc`, `ui/editor`.
