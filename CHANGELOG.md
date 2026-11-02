# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.8.0] - 2026-11-02

### Added
- **Progetto**: machine zero for the G-code — «Zero XY» (a page corner or its centre) and «Zero Z» (material surface or machine bed); shown on the drawing as small X/Y axes. Depths and safe Z in the toolpaths stay measured from the surface.
- **Toolpaths**: cutting direction «Concorde» (climb, default) or «Discorde» (conventional), for profiles out/in and pockets (spindle clockwise).
- **Toolpaths**: side allowance («Sovram.»): roughing stays that far from the wall, then one finishing lap at full depth; with tabs, roughing and finishing lift at the same places.
- **Toolpaths**: peck drilling — after each peck the tool comes back down fast to 0.5 mm above the bottom instead of plunging slowly from safe Z.
- **UI**: «Rampa e ponticelli» became «Opzioni di taglio» (direction, allowance, ramp, tabs).

### Changed
- **Toolpaths**: profiles were cut conventional and pockets climb; both now follow the chosen direction (climb by default), so existing profiles are cut in the opposite direction unless set to «Discorde».

### Notes
- **File format**: new optional `page.xy`, `page.z0`, `params.dir`, `params.allowance`; older projects open with bottom-left / surface zero, climb, no allowance; `FILE_VERSION` stays 1.
- **Docs/Test**: `core/types`, `core/file`, `core/toolpath`, `ui/paths-panel`, `ui/shell`, `ui/editor` docs and `docs/INDEX.md` updated; new `tests/cutting.test.ts`, machine-zero test in `tests/toolpaths.test.ts`, round-trip test in `tests/file.test.ts`; `VERSION`, `package.json`, README badge set to 0.8.0. Validation: `npm test` 115/115 passed, `npm run build` ok; app driven in headless Chrome (rectangle, zero at centre / bed, profile with allowance, Mach2 mm G-code: X/Y centred, Z +18, width = figure + 2 × (r + allowance), clockwise = climb), no errors.

## [0.7.0] - 2026-11-01

### Added
- **Simulazione**: «3D» button — the block (page × material thickness) shown in 3D and carved by the toolpaths up to the simulation time, with the tool; play, pause and the scrub bar drive it; with nothing simulated it shows the finished work. Drag to rotate, wheel to zoom, double click for the initial view; «3D» again (or Stop) goes back to the drawing. Through cuts show as holes.
- **Core**: `core/stock` (height map, `carve` for flat end mills, incremental `Carver`).
- **UI**: `ui/view3d` (WebGL2, no libraries).

### Notes
- Flat end mills only (V and ball nose not simulated); the block is the page area.
- **Docs/Test**: new `docs/modules/core/stock.md`, `docs/modules/ui/view3d.md`, `tests/stock.test.ts`; `docs/INDEX.md`, `ui/paths-panel`, `ui/shell` docs updated; `VERSION`, `package.json`, README badge set to 0.7.0. Validation: `npm test` 108/108 passed, `npm run build` ok; 3D view rendered in headless Chrome (SwiftShader) from the dev-server modules: pocket, through profile with tabs and tool drawn, no WebGL errors. The app UI itself (button, panel wiring) not checked in the browser (Chrome extension not connected).

## [0.6.0] - 2026-11-01

### Added
- **Progetto**: material thickness («Sp.», default 18 mm) next to the page width and height; saved in the project. The top of the material is Z 0.
- **Toolpaths**: creating or updating a toolpath deeper than the material warns how far it goes past it (it is still created: a little extra depth to cut through is common); the warning also shows in the info of the selected toolpath.

### Changed
- **G-code**: the material height passed to the post-processor (`ZMATERIAL`) is the thickness, instead of the deepest cut.

### Notes
- **File format**: new `page.t`; older projects open with 18 mm, `FILE_VERSION` stays 1.
- **Docs/Test**: `core/types`, `core/file`, `core/doc`, `core/toolpath`, `ui/shell`, `ui/paths-panel` docs updated; thickness tests in `tests/file.test.ts` and `tests/toolpaths.test.ts`; `VERSION`, `package.json`, README badge set to 0.6.0. Validation: `npm test` 100/100 passed, `npm run build` ok; browser check not run (Chrome extension not connected).

## [0.5.1] - 2026-11-01

### Changed
- **Allinea**: the reference is now the object selected last (default «Ultimo selezionato», replacing «Primo oggetto»): with two objects the first moves onto the second, with three the first two move onto the third. With a marquee selection the last one is the last drawn. «Selezione» and «Pagina» are unchanged.
- **Docs/Test**: `docs/modules/ui/shell.md` updated; `VERSION`, `package.json`, README badge set to 0.5.1. Validation: `npm test` 99/99 passed, `npm run build` ok; browser check not run (Chrome extension not connected).

## [0.5.0] - 2026-11-01

### Added
- **Toolpaths**: «Simulazione» section in Percorsi: the tool runs along the selected toolpaths (or all visible ones) in machining order, leaving the removed material as a tool-wide translucent trace; play/pause, scrub bar, speed 10×–1000×, stop; elapsed / total time and current Z.
- **Core**: `core/sim` (`simulate`, `toolAt`, `RAPID_FEED`).

### Changed
- **Toolpaths**: the time estimate now counts plunges at the plunge rate and rapids at 5000 mm/min (before: cutting length at the feed only), shown as m:ss; with no or several toolpaths selected the list also shows the total job time.
- **Docs/Test**: new `docs/modules/core/sim.md` and `tests/sim.test.ts`; `docs/INDEX.md`, `ui/editor`, `ui/paths-panel`, `ui/shell` docs updated; `VERSION`, `package.json`, README badge set to 0.5.0. Validation: `npm test` 99/99 passed, `npm run build` ok; browser check not run (Chrome extension not connected).

## [0.4.1] - 2026-11-01

### Changed
- **Assistente**: simpler sidebar. Long instruction paragraphs under Disegna and Modifica vettori moved to the section tooltips; Trasforma, Allinea, Forme and Matrice merged into one «Selezione» section (closed by default) with small sub-headings; the duplicated «Impostazioni per il disegno col mouse» fields removed — mouse drawing now uses the «Crea oggetto 2D» values (polygon sides, star points and radii, rectangle corner radius).
- **Percorsi**: compact settings — tool in a 2×2 grid, depth / pass / safe Z on one row, ramp and tabs in a «Rampa e ponticelli» sub-section that opens only when needed; the «nuovo percorso» hint moved to the button tooltip.
- **Docs/Test**: `ui/shell`, `ui/create-panel`, `ui/paths-panel` docs updated; `VERSION`, `package.json`, README badge set to 0.4.1. Validation: `npm test` 92/92 passed, `npm run build` ok; browser check not run (Chrome extension not connected).

## [0.4.0] - 2026-11-01

### Added
- **Toolpaths**: ramp entry (profiles and pockets): the tool plunges only to the previous pass, descends along the contour over the given length, then cuts a full lap at depth.
- **Toolpaths**: holding tabs on profiles: count, bridge width and height; passes deeper than the tab top lift over width + Ø, evenly spaced. Shown on the canvas as thick bars.

### Fixed
- **Toolpaths**: every contour pass now ends with a vertical retract to safe Z. Before, a pocket moved from one ring to the next with a rapid that climbed while moving sideways, through uncut material.

### Notes
- **File format**: new optional params `ramp`, `tabs`, `tabWidth`, `tabHeight`; older projects open unchanged (plunge, no tabs), `FILE_VERSION` stays 1.
- **Docs/Test**: `core/types`, `core/file`, `core/toolpath`, `ui/paths-panel`, `ui/editor` docs and `docs/INDEX.md` updated; new `tests/tabs.test.ts`, file round-trip test. Validation: `npm test` 92/92 passed, `npm run build` ok; G-code checked with the Mach2 mm post; browser check not run (Chrome extension not connected).

## [0.3.1] - 2026-11-01

### Removed
- **Editor**: the "Pagina vuota" placeholder text (and its two hint lines) drawn in the middle of an empty page.
- **Docs/Test**: `docs/modules/ui/editor.md` reviewed, no change needed; `VERSION`, `package.json`, README badge set to 0.3.1. Validation: `npm test` 83/83 passed, `npm run build` ok.

## [0.3.0] - 2026-11-01

### Added
- **Editor**: copy, cut and paste of vectors with Cmd/Ctrl+C, X, V (they did nothing before). Each paste after a copy lands 5 mm further right and down, so copies do not stack; after a cut the first paste goes back in place. Cut and paste are single undo steps; inside an on-canvas number field the keys keep working on text.
- **Core**: in-memory clipboard in `Doc` (`copy`, `cut`, `paste`, `canPaste`), outside undo history and the project file.
- **Docs/Test**: `docs/modules/core/doc.md`, `docs/modules/ui/editor.md` updated; clipboard test in `tests/ops.test.ts`; `VERSION`, `package.json`, README badge set to 0.3.0. Validation: `npm test` 83/83 passed, `npm run build` ok; browser check not run (Chrome extension not connected).

## [0.2.1] - 2026-11-01

### Changed
- **Create panel**: the polygon starts with 6 sides (was 5), the same default as mouse drawing and the toolbar "Lati poligono" field.
- **Docs/Test**: `docs/modules/ui/create-panel.md` reviewed, no change needed; `VERSION`, `package.json`, README badge set to 0.2.1. Validation: `npm test` 82/82 passed, `npm run build` ok.

## [0.2.0] - 2026-11-01

### Added
- **Editor**: "Intersezione" object snap (✕ marker) at the crossing of any two segments — lines, polylines, arcs, outlines of closed shapes, and the polyline being drawn. Endpoints win when a vertex is also a crossing. Works in drawing, stepwise insertion, node editing and moving.
- **Core**: `segIntersect` and `crossingsNear` in `core/ops`.
- **Docs/Test**: `docs/modules/core/ops.md`, `docs/modules/ui/editor.md` updated; new tests in `tests/ops.test.ts`; `VERSION`, `package.json`, README badge set to 0.2.0. Validation: `npm test` 82/82 passed, `npm run build` ok; browser check not run (Chrome extension not connected).

## [0.1.1] - 2026-11-01

### Fixed
- **Editor**: stepwise insertion from the "Crea oggetto 2D" panel now snaps every point after the first (size, radius, angle) to endpoints, midpoints, centres and the grid, like the first click; on an object point the measure is exact (no step rounding, no soft 90° snap).
- **Docs/Test**: `docs/modules/ui/editor.md` updated; `VERSION`, `package.json`, README badge set to 0.1.1. Validation: `npm test` 80/80 passed, `npm run build` ok; browser check not run (Chrome extension not connected).

## [0.1.0] - 2026-11-01

### Added
- **Baseline**: first versioned state of ArtForge (formerly ArtCraft) — 2D vector editor (ArtCAM-style), parametric shapes, fillet/chamfer/offset, boolean ops, arrays, DXF import/export, `.afg` project files (old `.acf`/`artcraft` files still open), profile/pocket/drill toolpaths and 247 ArtCAM `.con` post-processors.
- **Standards**: adopted `dev_standards` GOLDEN_STD 1.7.0 with the UI Visual Restraint addendum; added `AGENTS.md`, `CLAUDE.md`, `docs/INDEX.md` and one doc per module under `docs/modules/`; source files link to their doc.
- **Docs/Test**: `VERSION` and `package.json` set to 0.1.0. Validation: `npm test` and `npm run build` (results in the adoption report).
