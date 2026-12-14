# ui/shell

**Source:** `src/ui/main.ts`, `src/ui/icons.ts`, `index.html`

App entry point and layout.

- `index.html` — markup, all CSS (colour tokens on `:root` — toolpaths `--cut` #a83838, brick red —, bevelled `--raised`/`--pressed`/`--sunken`), panel structure.
  Assistant tab: *Draw* and *Edit vectors* (tool grids; usage hints in the summary `title`), the contextual *Move* and *Array* panels (hidden until needed), *Text* (`ui/text-panel`, hidden until a «Text» button — Draw grid or left toolbar — shows it with the cursor in the text; the same button or «Close» hides it; it is not a canvas tool), *Create 2D object*, and one *Selection* section (closed by default) with Trasforma / Allinea / Distribuisci / Forme / Matrice as `.settings` sub-headings. Keep long instructions out of the panel: tooltips and the status bar carry them.
  Compact mode (`#compact` toggle at the right of the sidebar tabs, `body.compact`, remembered in `localStorage` `artforge.compact`): every command is a small icon in the left toolbar, two columns of 27 px, groups split by `.sep` lines — drawing tools and Testo | fillet, chamfer, offset | one group per *Selection* sub-heading (Trasforma, Allinea, Distribuisci, Forme). The Selezione icons are `.cmd` buttons created at start-up that click the sidebar button, titled «group: name»; the two *Array* ones (`.cmd.always`) are in the left toolbar in normal mode too. The sidebar keeps only data entry: *Draw* (`#dsec`) and *Edit vectors* (`#msec`) are hidden, and in *Selection* (`#ssec`) the icon buttons (class `ib`), rows made only of them and the command-only headings (`.cmdonly`) are hidden, leaving position/size, angle and align reference; Sposta and Serie parameters are contextual panels (`ui/series-panel`).
  Interface zoom (`#zoom` in the status bar: `#zout` −, `#zv` percentage — click resets to 100% —, `#zin` +; 60–200 % in 10 % steps, remembered in `localStorage` `artforge.zoom`): sets `--uiz` on `<html>`, which has `zoom:var(--uiz)`; `body` height is `calc(100vh / var(--uiz))` so the grid still fills the window. Canvases measure themselves with `getBoundingClientRect` (rendered pixels), so drawing and pointer maths need no change; a `resize` event is dispatched after each change. Anything positioned in CSS pixels from canvas coordinates must divide by `--uiz` (see `ui/entry`).

  Name (`#brand`, right of the project name `#docname` at the top of the sidebar): «art_forge» as text only — *art* in Georgia italic, brick red (the artistic side), `_forge` in bold monospace, navy (the technical side: the underscore reads as code), as in the README wordmark `docs/logo.svg` — a link to the GitHub repository.

  Favicon: `docs/icon.svg` (an end mill carving a groove in wood) inlined in `index.html` as an SVG data URI (no file to fetch, so it also works from `file://`); edit `docs/icon.svg`, then re-inline it.

  Version (`#ver`, rightmost in the status bar): «ArtForge x.y.z» from `package.json` (set by `main.ts`), a link to the GitHub repository in a new tab.
  Ids must stay unique: the tab-count field is `#tabn` because `#tabs` is the sidebar tab bar.
  Main area: the 2D canvas `#cv` and the 3D canvas `#cv3` (hidden unless the 3D view is on).
  Toolpaths tab (`data-acc`): toolpath list (`.keep`, always as the user leaves it), then *Simulation* (`#simsec`: scrub bar, play/stop, 3D, speed; closed at start), *Toolpath settings* (`#tpsec`, open at start) and *G-code* (`#gcsec`, closed) as an accordion — `main.ts` closes the sibling sections (not `.keep`) of any `[data-acc]` container when one opens (`toggle` listened in the capture phase).
- `main.ts` — creates `Doc` and `Editor`, wires toolbar, sidebar tabs (Project / Assistant / Toolpaths; leaving the Assistant switches the canvas back to the Select tool), colour palette (ten basic swatches), transform, align/distribute (reference *Last selected* — default: the last object in `doc.selection`, which keeps click order, stays put and the others align to it; or the selection box, or the page), boolean ops, join/close/reverse, arrays, the *Array* buttons (open `ui/series-panel`), page (L, A, material thickness *Th.*, machine zero *Zero XY* / *Zero Z*)/snap/history, files (`importDrawing`: .dxf via `core/dxf`, .svg via `core/svg`, errors in the status bar); mounts the panels and `window.artforge` (`ui/api`, with `pageInputs` to refresh the page fields).
- `icons.ts` — inline 24×24 SVG icons (`icon(name, size)`), `currentColor`.

The classic desktop-CAD look is deliberate project intent (see `AGENTS.md`).
