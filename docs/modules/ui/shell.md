# ui/shell

**Source:** `src/ui/main.ts`, `src/ui/icons.ts`, `index.html`

App entry point and layout.

- `index.html` — markup, all CSS (ArtCAM colour tokens on `:root`, bevelled `--raised`/`--pressed`/`--sunken`), panel structure.
  Assistente tab: *Disegna* and *Modifica vettori* (tool grids; usage hints in the summary `title`), *Crea oggetto 2D*, and one *Selezione* section (closed by default) with Trasforma / Allinea / Distribuisci / Forme / Matrice as `.settings` sub-headings. Keep long instructions out of the panel: tooltips and the status bar carry them.
  Main area: the 2D canvas `#cv` and the 3D canvas `#cv3` (hidden unless the 3D view is on).
  Percorsi tab: toolpath list, *Simulazione* (scrub bar, play/stop, 3D, speed), settings, G-code.
- `main.ts` — creates `Doc` and `Editor`, wires toolbar, sidebar tabs (Progetto / Assistente / Percorsi), colour palette (ArtCAM `DEFAULT.PAL`), transform, align/distribute (reference *Ultimo selezionato* — default: the last object in `doc.selection`, which keeps click order, stays put and the others align to it; or the selection box, or the page), boolean ops, join/close/reverse, arrays, page (L, A, material thickness *Sp.*, machine zero *Zero XY* / *Zero Z*)/snap/history, files; mounts the panels.
- `icons.ts` — inline 24×24 SVG icons (`icon(name, size)`), `currentColor`.

The ArtCAM look is deliberate project intent (see `AGENTS.md`).
