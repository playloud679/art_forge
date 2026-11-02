# ui/tool-library

**Source:** `src/ui/tool-library.ts` · **Tests:** none (browser check; the data in `tests/tools.test.ts`)

`mountToolLibrary(doc, apply, current)` → `{ toggle, render }` — the «Libreria…» box in the Percorsi panel's Utensile section (not an ArtCAM-style database dialog):

1. **Forma** — four buttons (Piana, Sferica, A V, Punta); opens on the shape of the tool being edited.
2. **Materiale** — the project's material (`doc.page.mat`, saved with the project).
3. **Sizes** of that shape, each with spindle speed and feed computed by `core/tools.cutData` for the material and the machine (tooltip: plunge and depth per pass). A click calls `apply(tool, data)`; the current tool is highlighted.
4. **The machine's limits** (min/max rpm, max feed) — the user's, remembered in `localStorage` `artforge.machine`.

**Depends on:** `core/tools`, `core/doc`, `ui/icons`.
