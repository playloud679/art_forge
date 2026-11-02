# ui/shell

**Source:** `src/ui/main.ts`, `src/ui/icons.ts`, `index.html`

App entry point and layout.

- `index.html` — markup, all CSS (ArtCAM colour tokens on `:root`, bevelled `--raised`/`--pressed`/`--sunken`), panel structure.
  Assistente tab: *Disegna* and *Modifica vettori* (tool grids; usage hints in the summary `title`), the contextual *Sposta* and *Serie* panels (hidden until needed), *Testo* (`ui/text-panel`, hidden until a «Testo» button — Disegna grid or left toolbar — shows it with the cursor in the text; the same button or «Chiudi» hides it; it is not a canvas tool), *Crea oggetto 2D*, and one *Selezione* section (closed by default) with Trasforma / Allinea / Distribuisci / Forme / Matrice as `.settings` sub-headings. Keep long instructions out of the panel: tooltips and the status bar carry them.
  Compact mode (`#compact` toggle at the right of the sidebar tabs, `body.compact`, remembered in `localStorage` `artforge.compact`): every command is a small icon in the left toolbar, two columns of 27 px, groups split by `.sep` lines — drawing tools and Testo | fillet, chamfer, offset | one group per *Selezione* sub-heading (Trasforma, Allinea, Distribuisci, Forme). The Selezione icons are `.cmd` buttons created at start-up that click the sidebar button, titled «group: name»; the two *Serie* ones (`.cmd.always`) are in the left toolbar in normal mode too. The sidebar keeps only data entry: *Disegna* (`#dsec`) and *Modifica vettori* (`#msec`) are hidden, and in *Selezione* (`#ssec`) the icon buttons (class `ib`), rows made only of them and the command-only headings (`.cmdonly`) are hidden, leaving position/size, angle and align reference; Sposta and Serie parameters are contextual panels (`ui/series-panel`).
  Ids must stay unique: the tab-count field is `#tabn` because `#tabs` is the sidebar tab bar.
  Main area: the 2D canvas `#cv` and the 3D canvas `#cv3` (hidden unless the 3D view is on).
  Percorsi tab: toolpath list, *Simulazione* (scrub bar, play/stop, 3D, speed), settings, G-code.
- `main.ts` — creates `Doc` and `Editor`, wires toolbar, sidebar tabs (Progetto / Assistente / Percorsi), colour palette (ArtCAM `DEFAULT.PAL`), transform, align/distribute (reference *Ultimo selezionato* — default: the last object in `doc.selection`, which keeps click order, stays put and the others align to it; or the selection box, or the page), boolean ops, join/close/reverse, arrays, the *Serie* buttons (open `ui/series-panel`), page (L, A, material thickness *Sp.*, machine zero *Zero XY* / *Zero Z*)/snap/history, files (`importDrawing`: .dxf via `core/dxf`, .svg via `core/svg`, errors in the status bar); mounts the panels.
- `icons.ts` — inline 24×24 SVG icons (`icon(name, size)`), `currentColor`.

The ArtCAM look is deliberate project intent (see `AGENTS.md`).
