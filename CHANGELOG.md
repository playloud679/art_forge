# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Docs

- The scripting API `window.artforge` is presented as a tool for tests (Playwright), automation and agents, not for end users: a notice at the top of the README section and of `docs/modules/ui/api.md` says it may change without notice during the alpha, including in incompatible ways. The user manual keeps one line with the link.

## [0.28.0] - 2026-12-18

### Added

- Text panel: live preview. While the panel is open the text is drawn dashed on the page and follows every change of text, font, height, spacing, alignment and position, with its size in the panel and in the status bar; «Insert text» adds exactly what is shown. Before, the result could only be seen after inserting it.
- Text panel: centre X and Y fields (mm), starting at the page centre; the text was always placed at the centre of the page.

## [0.27.0] - 2026-12-18

### Added

- Built-in font *Sans (built-in)* in the Text panel, selected from the start: text can be inserted in every browser without opening a file. Firefox and Safari give no access to the computer's fonts, so before this, «Insert text» did nothing there until a `.ttf` was opened. It is a Latin subset (17 kB) of Liberation Sans 2.1.5, renamed «art_forge Sans» as the SIL OFL 1.1 requires; licence in `src/assets/fonts/OFL.txt`. The page grows by 23 kB.

### Changed

- The font list no longer starts with «— no font —», and «System» adds the computer's fonts to the list without changing the font in use.

## [0.26.2] - 2026-12-18

### Fixed

- Text panel: «Insert text» with no font chosen, in a browser without access to the computer's fonts (Safari, Firefox), told you to choose «System», a button that is hidden there. It now says to «Open…» a .ttf file and why.

## [0.26.1] - 2026-12-15

### Fixed

- A call that takes its arguments directly, given an options object, now says so: `polyline({ pts: [...] })` answered `"pts" must be an array of at least 2 points`, about the very key that was passed; now `polyline() takes an array of points, e.g. polyline([[0,0],[10,0]]), not an options object.` The same for every such call (`arc`, `move`, `rotate`, `boolean`, `offset`, `select`, `remove`, `svg`, `dxf`, `load`, `tools`, `moves`, `removeToolpaths`, `addPost`, `removePost`, `gcode`), each with its own example.

## [0.26.0] - 2026-12-15

### Changed — breaking

- **Vector ids are never implied in the scripting API.** `toolpath()` without `shapes` used every vector of the drawing, and so did `shapes: undefined` — an id variable left `undefined` by an earlier error made the toolpath cut vectors nobody asked for. The panel uses the selection, but the API documented and did "all the vectors", so `shapes` is now required. `shapes` (and `ids` in `move`, `rotate`, `offset`, `boolean`, `select`, `remove`) passed but `undefined`, `null` or `[]` throws "was passed but is undefined: give the ids of the vectors to use…" and changes nothing; `move`, `rotate`, `offset` and `boolean` with `ids` undefined used to act on every vector. `select([])` still clears the selection. Toolpath ids: `removeToolpaths()` with no argument still removes every toolpath, but an argument that is `undefined`, `null` or `[]` throws; `gcode()` with ids absent or `undefined` still takes every toolpath (it only reads), `null` or `[]` throws.

## [0.25.3] - 2026-12-15

### Fixed

- A scripting call that fails changes nothing: no half-made vectors or toolpaths, no change of selection or page, and no empty step in the undo history. Before, an error inside a change (e.g. `artforge.move()` far enough to overflow to Infinity, refused by the core since 0.25.1) left an undo step that undid nothing. `Doc.change(f)` runs a change all or nothing; the API uses it for every mutation.

## [0.25.2] - 2026-12-15

### Fixed

- An empty toolpath says why, in `artforge.toolpath()` and in the Toolpaths panel, instead of "open vectors, or the tool is too wide": which vector is open when the kind needs closed ones; the tool's diameter (plus the allowance) against the smallest side of the widest vector when it does not fit; which vector is not valid geometry (fewer than 3 points, or no area). Vectors skipped for those reasons are named after the main one (`core/toolpaths.emptyReason`).

## [0.25.1] - 2026-12-15

### Fixed

- Invalid geometry can no longer enter the document by any way, not only through the scripting API: the core refuses a point that is NaN or infinite when a shape is made (`ops.mk`, used by every drawing primitive) and whenever the document takes vectors or toolpaths (`Doc.add`, `replaceSelected`, `addToolpath`, `replaceToolpath`, `load`), before changing anything. Project files already dropped such points when read.

## [0.25.0] - 2026-12-15

### Changed — breaking

- **The scripting API checks every argument** (`ui/args`, a few functions, no library). Before, a wrong name was ignored: `artforge.circle({ cx: 50, cy: 50, r: 15 })` drew a circle centred on NaN and the next `toolpath()` failed with a misleading "open vectors, or the tool is too wide". Now the call itself throws `artforge: unknown option "cx" for circle(); valid: x, y, r. Did you mean "x"?`. Every call that takes options refuses unknown names (with the nearest valid one when the slip is obvious) and names a missing required option; numbers must be finite, and > 0 for radii, widths, depths and diameters; `kind`, materials, post-processors, tool names, `op`, `dir` and the other lists are checked, and the message lists the valid values; vector and toolpath ids must exist, one id or an array. Calls refused now that were accepted: unknown options (`toolpath()` used to pass them on unchecked), negative or zero sizes (`rect` with a negative `w` drew leftwards), `polygon` with fewer than 3 sides, `vAngle` of 180° or more, `rpmMin` above `rpmMax`, missing toolpath ids in `gcode()` and `removeToolpaths()` (silently skipped before), an unknown `tools()` shape.

### Added

- `docs/modules/ui/api.md`: for every call its arguments, which are required and their defaults, and a section on errors; `tests/api.test.ts` runs the API in Node, including the examples of the README and of that page.

## [0.24.0] - 2026-12-15

### Added

- `artforge.machine.reset()`: the machine profile back to its defaults (8000–24,000 rpm, 6000 mm/min, rigid, spin-up 3 s, park 20 mm). `artforge.machine(m)` keeps merging `m` into the stored profile; `docs/modules/ui/api.md` shows how to turn a field off (`machine({ light: false })`).

### Fixed

- A change of the machine profile from the console now shows at once in the library (*Your machine*, *Frame*) and in the G-code fields (*Spin-up*, *Park Z*); before, the panels kept the old values until reloaded.

## [0.23.3] - 2026-12-15

### Changed

- The default post-processor `gcode_arc_mm` is renamed **`gcode_g17_mm`** ("G-code with G17, straight moves"): it never wrote G2/G3, it only adds the G17 plane, so its output matched `gcode_mm` apart from that line and the move home. Why a rename and not arcs: toolpaths keep no arcs (shapes are polylines, offsets come from Clipper as polygons, every move is a straight segment), so writing G2/G3 would mean fitting arcs to every toolpath, more than a contained change to the generator. Future work: arc fitting in `core/toolpath` (fillets, circles, round offsets) with G2/G3 templates in the posts. The old name keeps working in `artforge.gcode('gcode_arc_mm')` and `removePost`; project files never stored the post name, so every saved project opens as before.

## [0.23.2] - 2026-12-15

### Fixed

- *Frame = Light* now halves the feed it promised: the factor is applied last, after the spindle limit, the machine's feed cap and the deflection limit, to feed, plunge and depth per pass. Before, it scaled the chip load ahead of the feed cap, so with the default machine (6000 mm/min) a Ø6 in MDF went from F6000 only to F5940, with half the pass. Now F3000, plunge 900, pass 3 mm. The light values are rounded down and never exceed half the rigid ones; the bend can only get smaller.

## [0.23.1] - 2026-12-15

### Fixed

- G-code: a move identical to the line before it is no longer written (e.g. `G0Z5.000` twice at the end of the program); numbered posts keep continuous line numbers.

## [0.23.0] - 2026-12-14

### Added

- Profiles: *Overcut (mm)*, saved with the project, shown when the depth reaches the material thickness, cuts that much deeper into the spoilboard so a through cut leaves no skin; tabs keep the same height above the bottom of the part. Default 0 (no change); also `overcut` in `artforge.toolpath()`.

## [0.22.0] - 2026-12-14

### Added

- G-code: a park height, separate from the safe Z (*G-code → Park Z*, default 20 mm above the surface, remembered with the machine; `artforge.gcode(post, ids, { parkZ })`). The program goes up there at the start, at a tool change and before the last move home, instead of travelling home 5 mm above the work. It is written by `[ZH]`, ArtCAM's home Z, so imported posts using `[ZH]` follow it too.

## [0.21.0] - 2026-12-14

### Added

- Machine profile: *Library → Frame = Light* for hobby routers (3018 class): depth per pass and chip load × 0.5 (`LIGHT_FACTOR`), on top of which the machine's feed cap and the deflection limit still apply. Ø6 in MDF on a 12,000 rpm light machine: 12,000 rpm, 3 mm passes, 3360 mm/min (rigid 24,000 rpm machine: 21,200 rpm, 6 mm, 6000 mm/min).
- `artforge.machine(m?)` reads or changes the machine profile; `artforge.toolpath()` and `artforge.cutData()` now use it (before, the scripting API always assumed the default machine).

## [0.20.0] - 2026-12-14

### Changed

- New profiles and pockets ramp into the material by default: 10 × the pass depth along the contour (about 6°); the *Ramp* field empty = auto, 0 = straight plunge. Toolpaths made before keep their setting.
- From the second pass on, the tool comes down in rapid to 0.5 mm above the depth already cut (above the tab top on a tab) and feeds only the rest, instead of plunging at plunge feed all the way from safe Z.

## [0.19.0] - 2026-12-14

### Added

- G-code: the program waits for the spindle to reach its speed after every M3 (start and tool changes): `G4 P<seconds>`, default 3 s, set in *G-code → Spin-up (s)* (remembered with the machine) or `artforge.gcode(post, ids, { dwell })`; 0 = no wait. Bundled posts use the new `[DWELL]` variable; imported ArtCAM posts are unchanged. `G4 P` is in seconds on GRBL and LinuxCNC, and on Mach3 unless it is set to read G04 in milliseconds.

## [0.18.1] - 2026-12-14

### Changed

- The art_forge name is shown once, large, at the top of the sidebar on every tab (it replaces the old «ArtForge» heading of the Project tab and the small name beside the file name).
- The left drawing toolbar appears only in the Assistant tab; Project and Toolpaths give its space to the drawing.

## [0.18.0] - 2026-12-14

### Added

- New asks for the material size (W, H, thickness) and the job origin: click a corner or the centre of the sheet sketch; Zero Z on surface or bed. Prefilled from the current page.

## [0.17.9] - 2026-12-14

### Changed

- Opening the Toolpaths or Project tab releases the drawing or editing tool chosen in the Assistant and switches the canvas back to Select.

## [0.17.8] - 2026-12-14

### Changed
- **Wording** (README, `index.html`, code comments, module docs, `AGENTS.md`): ArtForge is described by what it is — a free 2D CAM for CNC routers, familiar to ArtCAM users — and ArtCAM is named only for compatibility (it reads ArtCAM `.con` post-processors), with the trademark note. Colour tokens and the palette are described as ArtForge's own.
- **Docs/Test**: `ui/shell`, `ui/editor`, `ui/paths-panel`, `ui/tool-library`, `core/post` docs reworded; `VERSION`, `package.json`, README badge set to 0.17.8.

## [0.17.7] - 2026-12-14

### Changed
- **Name written art_forge** (`docs/logo.svg`, `index.html`): *art* — the artistic side — in an italic serif, brick red; `_forge` — the technical side, the underscore of a code identifier — in a bold monospace, navy; in the README wordmark and beside the project name.
- **Docs/Test**: `ui/shell` doc updated; `VERSION`, `package.json`, README badge set to 0.17.7.

## [0.17.6] - 2026-12-14

### Removed
- **The «A» logo** (`docs/icon.svg`, `docs/logo.svg`, `index.html`): gone from the page, the README wordmark and the favicon. The page and the README show the name only (*Art* italic serif red, *Forge* bold sans navy); the favicon is again the end mill carving a groove (from 0.17.2).
- **Docs/Test**: `ui/shell` doc updated; `VERSION`, `package.json`, README badge set to 0.17.6.

## [0.17.5] - 2026-12-14

### Changed
- **Name in the logo** (`docs/logo.svg`, `ui/shell`): *Art* — the artistic side — in an italic serif, brick red; *Forge* — the technical side — in a bold sans, navy; in the README wordmark and beside the project name.
- **Docs/Test**: `ui/shell` doc updated; `VERSION`, `package.json`, README badge set to 0.17.5.

## [0.17.4] - 2026-12-14

### Added
- **Logo in the page** (`ui/shell`): the V-carved «A» and «ArtForge» at the top of the sidebar, right of the project name, linking to the GitHub repository; the same `docs/icon.svg` as the favicon (gradient ids now `afb`/`afw`).
- **Docs/Test**: `ui/shell` doc updated; `VERSION`, `package.json`, README badge set to 0.17.4. Validation: `npm test` 190/190, `npm run build` ok; headless Chrome: logo and name shown beside «Untitled».

## [0.17.3] - 2026-12-14

### Changed
- **Logo and favicon** (`docs/icon.svg`, `docs/logo.svg`, `index.html`): a V-carved «A» in wood (each groove with a lit and a shaded wall, as a V bit leaves it) on a square bevelled tile in the ArtCAM title-bar blue `#0a246a` — it recalls ArtCAM's era, colours and V-carving, without copying its mark. Replaces the end-mill-and-groove icon of 0.17.2.
- **Docs/Test**: `VERSION`, `package.json`, README badge set to 0.17.3.

## [0.17.2] - 2026-12-14

### Added
- **Logo** (`docs/icon.svg`, `docs/logo.svg`): an end mill carving a curved groove in wood, with the toolpath in the app's brick red; the wordmark «ArtForge — 2D CAM for CNC routers» heads the README. Original artwork in the spirit of early-2000s Windows CAM, not a copy of any vendor's mark.
- **Favicon** (`index.html`): the new icon, inline as an SVG data URI (works from `file://`), in place of the blue «A».
- **Docs/Test**: `ui/shell` doc updated; `VERSION`, `package.json`, README badge set to 0.17.2.

## [0.17.1] - 2026-12-14

### Added
- **Version in the interface** (`ui/shell`): «ArtForge 0.17.1» at the right of the status bar, from `package.json`, linking to the GitHub repository.
- **Docs/Test**: `ui/shell` doc updated; `VERSION`, `package.json`, README badge set to 0.17.1.

## [0.17.0] - 2026-12-14

### Changed
- **Own DXF reader** (`core/dxf`): `dxf-parser` (and its `loglevel`) removed; the app now has one runtime dependency, `clipper-lib`. The reader takes the ASCII group-code pairs of the ENTITIES section: LINE, CIRCLE, ARC, LWPOLYLINE, old-style POLYLINE/VERTEX/SEQEND. Same shapes as before on the files tried (four logos, 177–194 shapes each, identical point counts and bounding boxes).

### Fixed
- **Polyline arcs** (`core/dxf`): bulges in (LW)POLYLINE vertices were dropped, so rounded corners and slots came in as straight lines; they are now arcs.
- **Mirrored entities** (`core/dxf`): arcs, circles and polylines with extrusion (0,0,-1), as AutoCAD writes mirrored geometry, came in on the wrong side; X is now negated.
- **Binary DXF** is refused with a message instead of importing nothing.

### Notes
- Still not read (as before): SPLINE, ELLIPSE, INSERT (block references), text.
- **Docs/Test**: `core/dxf` doc rewritten; new `tests/dxf.test.ts` (9 tests). `VERSION`, `package.json`, README badge set to 0.17.0.

## [0.16.1] - 2026-12-14

### Fixed
- **Messages**: «1 vectors», «1 toolpaths» — counts in the status and panel messages now use the singular for one (`ui/paths-panel`, `ui/editor`, `ui/text-panel`).

### Changed
- **Comments**: the last code comments still naming the old Italian tabs and buttons now use the English names (`ui/main`, `ui/editor`, `ui/project`, `ui/series-panel`, `ui/paths-panel`, `ui/tool-library`).
- **README**: screenshot of the app (`docs/screenshot.png`) and a desktop-browser note next to the demo link.
- **Docs/Test**: module docs reviewed (no message texts documented, no change needed); `VERSION`, `package.json`, README badge set to 0.16.1. Validation: `npm test` 181/181, `npm run build` ok; headless Chrome on the published page: rectangle → outside profile → G-code (54 lines) → 3D view, no errors.

## [0.16.0] - 2026-12-14

### Changed
- **Own post-processors** (`src/postp`, `core/post`): the 247 ArtCAM/Delcam `.con` files are no longer bundled (they are not ours to redistribute). In their place six posts written for ArtForge: `gcode_mm`, `gcode_arc_mm` (still the default), `gcode_inch`, `grbl_mm`, `mach3_mm` (Mach3/Mach4/LinuxCNC, `T…M6` tool change), `hpgl`. They plunge at the plunge rate (`PLUNGE_RATE_MOVE`).
- **Tool description** `[TOOLDESC]` is plain ASCII (`Ø` → `D`, no brackets), so it is safe inside G-code comments.

### Added
- **Import your own post-processors** (`ui/posts`, `ui/paths-panel`, `ui/api`): *Toolpaths → G-code → Import .con…* takes one or more ArtCAM `.con` files (e.g. the whole Postp folder of an ArtCAM install), keeps them in the browser (localStorage `artforge.posts`) and lists them with ★; *Remove* deletes an imported one. Files that are not posts are refused. Scripting: `artforge.addPost(name, text)`, `artforge.removePost(name)`.
- **GitHub Pages** (`.github/workflows/pages.yml`): every push to `main` runs the tests, builds and publishes the app at https://playloud679.github.io/art_forge/.
- **Docs/Test**: `core/post`, `ui/api`, `ui/paths-panel` docs, README; tests moved to the new posts, a new test for plunge rate, ASCII comments and `isPost`; every bundled post must now give output. `GOLDEN_STD.md` 1.9.0 and `UI_VISUAL_RESTRAINT` 1.1 synced. `VERSION`, `package.json`, README badge set to 0.16.0. Validation: `npm test` 181/181, `npm run build` ok (no Delcam text in `dist/index.html`); headless Chrome from `file://`: 6 bundled posts, default G-code starts `G21G90G17`, an ArtCAM Axyz post imported via `addPost` → listed «★ Axyz_MultiTool_MM», G-code 37 lines, stored; *Remove* enabled on it, after removal back to 6 posts with `gcode_arc_mm` selected and *Remove* disabled; non-post text refused; bundled post not removable.

## [0.15.0] - 2026-11-06

### Added
- **XY (trochoidal) strategy for pockets and profiles** (`core/toolpath`, `ui/paths-panel`): *Strat.* Z / XY. With XY each layer is as deep as the cutting length: the tool enters with a helix (one *Pass.* per turn, a hole 0.2 × Ø wider than the tool so the chips get out), then advances along the line with small loops, *Passo XY* mm per turn, in a slot 1.2 × Ø wide whose edge is exactly on the wall. Pockets are cleared with such slots from the middle outwards, linked by short trochoidal moves. Tabs, allowance, finishing laps and spring pass work as before. Also from the scripting API (`strategy: 'xy'`, `xyStep`).
- **Cutting length in the library** (`core/tools`): every tool has `fluteLen` (flat/ball 3 × Ø within 4–30 mm, drills 6 × Ø, V bits their cone); editable as *Tagl.*; the 3D cutter uses it.
- **Suggested trochoid step** (`core/tools.cutData.xyStep`): from the deflection at full cutting length with chip thinning, within 0.05 mm … 0.1 × Ø — e.g. Ø6 in MDF 0.6 mm.
- **Deselect toolpaths** (`ui/paths-panel`): a click on the empty part of the toolpath list clears the toolpath and vector selection.
- **English interface** (`index.html`, all `ui/*` panels, `core` messages): every label, tooltip, status and error message is in English; library tools are named `Flat Ø6 2F`, `Ball Ø6 2F`, `V-bit 90° Ø12`, `Drill Ø5 2F` (the scripting API looks tools up by these names); materials, operation names (`KIND_LABEL`), quote texts (`sides`, `points`, `Ro`/`Ri`) and the manual tool change comments in the G-code (`(TOOL CHANGE: FIT … - ZERO Z - RESUME)`) too. Numbers use the dot as decimal separator. Saved projects open as before (tool names inside them are kept).
- **Toolpath → vectors** (`ui/paths-panel`): selecting a toolpath in the list also selects on the canvas the vectors it was made from.
- **Docs/Test**: `core/toolpath`, `core/tools`, `core/types`, `core/sim`, `ui/paths-panel`, `ui/view3d`, `ui/api`, `ui/tool-library` docs; `tests/xy.test.ts` (6 tests). `VERSION`, `package.json`, README badge set to 0.15.0.

## [0.14.5] - 2026-11-06

### Added
- **Editable quotes** (`core/dims`, `ui/editor`): double click a length or radius quote of the selection, type the value, Enter. Width/height stretch the selection from the quote's start (a rounded rectangle keeps its corners); a radius resizes the circle, arc or polygon, or only the outer / inner points of a star; a radius also accepts `Ø`/`D` + diameter. One undo step; Esc cancels. Angles and the corner radius stay read-only.
- **Docs/Test**: `core/dims`, `ui/editor` docs; 3 new tests in `tests/dims.test.ts`. `VERSION`, `package.json`, README badge set to 0.14.5.

## [0.14.4] - 2026-11-06

### Changed
- **2D simulation as in ArtCAM** (`ui/editor`): the canvas no longer paints the swept area (translucent bands as wide as the cutter, darker where toolpaths overlap); it shows only the toolpath lines and the tool moving along them. The removed material is in the 3D view.
- **Docs**: `ui/editor`, `ui/shell` docs updated; `VERSION`, `package.json`, README badge set to 0.14.4.

## [0.14.3] - 2026-11-06

### Changed
- **ArtCAM toolpath colour** (`ui/shell`): toolpaths and the simulated cut are drawn brick red (`--cut` #a83838, measured on an ArtCAM 2D view) instead of blue; the selected toolpath stays in the highlight colour.
- **Toolpaths only on the Percorsi tab** (`ui/editor`, `ui/paths-panel`): on Assistente and Progetto the canvas shows just the drawing; toolpaths and the simulation come back when you return to Percorsi.
- **Docs/Test**: `ui/editor`, `ui/paths-panel`, `ui/shell` docs updated; `VERSION`, `package.json`, README badge set to 0.14.3. Validation: `npm test` 171/171, `npm run build` ok; headless Chrome, circle with a pocket: coloured canvas pixels 130 on Assistente (axes only), 11537 on Percorsi, 130 back on Assistente.

## [0.14.2] - 2026-11-05

### Changed
- **Percorsi tab less crowded** (`ui/shell`): *Simulazione*, *Impostazioni percorso* and *G-code* are an accordion — opening one closes the others; at start only *Impostazioni percorso* is open. The toolpath list stays as it is.
- **3D view closes when leaving Percorsi** (`ui/paths-panel`): switching to Assistente or Progetto with the 3D view on goes back to the 2D drawing.
- **Docs/Test**: `ui/shell`, `ui/paths-panel` docs updated; `VERSION`, `package.json`, README badge set to 0.14.2. Validation: `npm test` 171/171, `npm run build` ok; headless Chrome: start sim=closed/settings=open/G-code=closed, opening Simulazione closes settings, opening G-code closes Simulazione, 3D on then Assistente → 2D canvas back.

## [0.14.1] - 2026-11-05

### Added
- **Interface zoom** (`ui/shell`): − / % / + buttons at the right of the status bar scale the whole interface from 60% to 200% in 10% steps (click the percentage to go back to 100%), remembered in `localStorage` `artforge.zoom`. CSS `zoom` on `<html>` via `--uiz`; the body height is divided by it so the layout still fills the window; the on-canvas number fields (`ui/entry`) compensate for it.
- **Real cutter in the 3D view** (`ui/view3d`): the tool is no longer a plain cylinder but its real shape — flat end, ball nose hemisphere, V bit cone of its angle, 118° drill point — with helical flutes (as many as the tool has; straight on V bits) over the cutting length and the shank (3.175 / 6 mm for small cutters). `SimPath` carries `drill` and `flutes` for it.
- **Sharper 3D view** (`core/stock`, `ui/view3d`): the block has up to 1 000 000 cells (was 200 000; 200×150 mm: 0.17 mm cells instead of 0.39 mm, smaller pages down to 0.05 mm) and smooth shading — heights in a texture, normal per vertex lit per pixel, flat only on walls so edges stay sharp. Ball-nose scallops, V-carve slopes and rounded pocket corners now show.
- **Snap «Su linea»** (`ui/editor`): when no endpoint, midpoint, centre or crossing is in reach, the cursor snaps to the nearest point on any segment of any shape, selected or not (hourglass marker). Before, a point in the middle of a side of another vector could not be hit.

### Fixed
- **Typed numbers lost while drawing** (`ui/editor`, `ui/entry`): a digit, `.`, `,` or `-` typed while the on-canvas fields are shown goes into the focused field, else the first one (L), even when the field had lost the focus (after a drag or a click elsewhere). Panel fields keep their own typing.
- **On-canvas fields covering the pointer** (`ui/entry`): the length/angle fields while drawing are pushed out of a 28 px zone around the pointer and the snapped point, so they no longer hide where you are aiming.

### Changed
- **Docs/Test**: new `tests/toolmesh.test.ts`; `ui/shell`, `ui/entry`, `ui/editor`, `ui/view3d`, `core/sim` docs updated; `VERSION`, `package.json`, README badge set to 0.14.1. Validation: `npm test` 171/171, `npm run build` ok; headless Chrome (SwiftShader) 3D simulation of a pocket with Piana Ø6 2T and Sferica Ø4 2T and a profile with A V 90° Ø6: each cutter drawn with its own shape; 110×80 mm ball-nose pocket: smooth floor with scallops, rounded walls; headless Chrome from `file://`: at 130% the layout fills the window and the status bar shows «130%»; unselected closed triangle, polyline tool, first point and live segment: «Punto medio» at the side midpoint, «Su linea» on a side, «Estremo» at a vertex; fields clear of the pointer; with the focus on the page body, typing «7» while a segment is live puts 7 in the L field and focuses it.

## [0.14.0] - 2026-11-04

### Added
- **Scripting API `window.artforge`** (`ui/api`): page and material, drawing (`rect`, `circle`, `ellipse`, `polygon`, `star`, `polyline`, `arc`, `svg`, `dxf`), editing (`move`, `rotate`, `boolean`, `offset`, `remove`, `select`), tools and cutting data (`materials`, `tools`, `cutData`), toolpaths (`toolpath` with rpm/feeds/pass/stepover computed from tool + material unless given, `toolpaths` with cut/rapid length and time, `moves`, `removeToolpaths`, `optimize`), output (`posts`, `gcode`, `save`, `load`), `undo`/`redo`, `version`. Each change is one undo step and redraws the editor; errors throw `artforge: …`.
- **Manual tool change** (`core/post`): toolpaths chained in one program stop at each change of tool — up to safe Z, `M5`, a comment naming the tool to mount, `M0`, then `S…M3` at the new speed and a 3 s spin-up. On request (*Pausa al cambio utensile (M0)* in the G-code section, `artforge.gcode(post, ids, { pause: true })`), and always for G-code posts without a tool-change block. The program also names the first tool; the panel reports the pauses.
- **Machining order** `sortOps` (via `artforge.optimize()`): drilling → pockets/V-carve → inside/on-line profiles → outside profiles last, grouped by tool to save tool changes.

### Fixed
- **Lost tool changes**: with the 135 posts that have no tool-change block (`gcode_mm` among them) a job with several tools went on with the first tool and its speed. Now a manual tool-change pause is written for G-code posts; non-G-code posts get a warning in the panel.

### Changed
- **Default post-processor** `gcode_arc_mm` (G-code in mm): preselected in the G-code section (before: the first in alphabetical order, the HPGL plotter) and used by `artforge.gcode()` without a name.
- **Fewer rapids** in every generated toolpath: holes, contours and pocket pieces are visited nearest first; a profile finishes one contour (all passes and finishing laps) before the next, holes before the outline around them; pocket rings start near the tool; V-carve contours of each step are taken nearest first. 12 parts 60×60 mm, Ø6, 12 mm deep: rapids 8796 → 1700 mm (profiles), 97668 → 10233 mm (pockets); 30 scattered holes 5539 → 3594 mm. Existing projects regenerate with the new order (moves are derived data; the file format is unchanged).
- **Docs/Test**: new `docs/modules/ui/api.md`, `tests/optimize.test.ts`; `docs/INDEX.md`, `core/toolpath`, `ui/paths-panel`, `ui/shell` docs updated; post list moved to `ui/posts`; `VERSION`, `package.json`, README badge set to 0.14.0. Validation: `npm test` 167/167 passed, `npm run build` ok; headless Chrome from `file://`: page + rect/circle/star, three toolpaths with computed data (Ø6 in MDF: 21200 rpm, 6000 mm/min), `optimize()` → drill, pocket, profile-out; `gcode()` 3590 lines; unknown tool throws; rosette (V-carve V90 Ø12 + cut-out Ø6) with `gcode_mm` → one pause block, panel reports «1 pausa per cambio utensile (M0)»; no errors.

## [0.13.2] - 2026-11-02

### Fixed
- **Libreria utensili**: the deflection was estimated with the automatic stickout (3 × Ø, at least 5 mm) even when the toolpath goes deeper, e.g. a Ø1.5 cutter 6 mm deep. The stickout used is now at least the total depth + 1 mm, and the list updates when the depth changes.

### Added
- **Depth warning**: a flat or ball cutter asked to go deeper than its typical cutting length (3 × Ø) gets a warning — live under the depth fields, and when the toolpath is created or updated (e.g. «profondità 6 mm = 4 × Ø, oltre il tagliente tipico»). «Tot.» is the toolpath's depth chosen by the user (6 mm by default), not a library value.
- **Docs/Test**: `core/tools`, `ui/tool-library`, `ui/paths-panel` docs updated; `VERSION`, `package.json`, README badge set to 0.13.2. Validation: `npm test` 160/160 passed, `npm run build` ok; headless Chrome, MDF, depth 6: Ø1.5 → stickout 7 mm, pass 0.75, warning shown; Ø6 → no warning; no errors.

## [0.13.1] - 2026-11-02

### Changed
- **Avanzamenti in mm/s**: the Avanz. / Tuffo fields, the tool library and the messages show feeds in mm/s by default; a small «mm/s ↔ mm/min» selector next to «Utensile» switches (remembered in the browser) and converts the values in the form. Toolpaths, project files and G-code stay in mm/min.
- **Docs/Test**: new `docs/modules/ui/units.md`; `docs/INDEX.md`, `ui/paths-panel`, `ui/tool-library` docs updated; `VERSION`, `package.json`, README badge set to 0.13.1. Validation: `npm test` 160/160 passed, `npm run build` ok; headless Chrome: Ø6 in MDF → fields 100 / 30 mm/s, toolpath saved with 6000 / 1800 mm/min, G-code F6000, switch to mm/min → 6000 / 1800; no errors.

## [0.13.0] - 2026-11-02

### Fixed
- **Libreria utensili**: far too aggressive data for small cutters (e.g. Ø1 in MDF: 3210 mm/min and 1 mm per pass, enough to bend or break it). The chip load now grows with the diameter as in the makers' charts (D^1.3 instead of D^0.8: Ø1 in MDF → 1310 mm/min) and cutters under Ø3 never go deeper than half their diameter per pass.

### Added
- **Deflection limit** in the tool library: the tool's sideways bend is estimated as a cantilever (cutting force = material's specific force × depth × chip; stiffness from the diameter⁴, the stickout³); above 0.02 mm the depth per pass and then the feed are reduced, marked «⇣», with the estimate in the tooltip. New **Sporgenza** field (stickout from the collet; empty = 3 × Ø).
- **Material FR4 / PCB** (fibreglass board).
- **Finishing direction** («Finit.»: as roughing, climb, conventional) and **spring pass** («Passata a vuoto»: one more full-depth lap on the finished contour) for profiles and pockets — the usual cure for a cut that shifts sideways and flips side with the direction: climb roughing with allowance, then a light conventional finish and a spring pass.

### Notes
- **File format**: new optional params `finishDir`, `springPass`; `FILE_VERSION` stays 1.
- **Docs/Test**: `core/tools`, `ui/tool-library`, `core/types`, `core/file`, `core/toolpath`, `ui/paths-panel` docs updated; deflection, small-cutter and FR4 tests in `tests/tools.test.ts`, finishing-direction and spring-pass tests in `tests/cutting.test.ts`; `VERSION`, `package.json`, README badge set to 0.13.0. Validation: `npm test` 160/160 passed, `npm run build` ok; headless Chrome: Ø1 in hardwood with 20 mm stickout → «⇣», 0.1 mm per pass, 930 mm/min, deflection 0.020 mm; profile with allowance 0.3, conventional finish and spring pass saved; no errors.

## [0.12.0] - 2026-11-02

### Added
- **Libreria utensili** (Percorsi → Utensile → «Libreria…»): choose the **shape** (flat end mill, ball nose, V bit, drill), then the **material** (12: softwood, hardwood, MDF, plywood, acrylic, polycarbonate, PVC foam, HDPE/POM, aluminium composite, aluminium, brass, foam), then the size: 50 tools (flat Ø1–12 with 1, 2 or 3 flutes, ball Ø1–12, V bits 20°–120°, drills Ø1–10), each with spindle speed and feed already computed. A click fills the tool, rpm, feed, plunge, stepover and depth per pass; a V bit switches to V-carve (with its angle), a drill to drilling.
- **Cutting data by formula** (`core/tools.cutData`): spindle = cutting speed ÷ (π·Ø) within the spindle range; feed = rpm × flutes × chip load (scaled by diameter); plunge and depth per pass from the material; capped by **your machine's limits** (min/max rpm, max feed — remembered in the browser).
- **Material** saved with the project; tool **shape, flutes, V angle** saved with each toolpath.
- **3D**: ball noses carve a round groove; a V bit cuts a cone in any toolpath, not only V-carve.

### Notes
- **File format**: new optional `page.mat`, `tool.shape`, `tool.flutes`, `tool.angle`; `FILE_VERSION` stays 1.
- **Docs/Test**: new `docs/modules/core/tools.md`, `ui/tool-library.md`, `tests/tools.test.ts`, ball-nose test in `tests/stock.test.ts`; `docs/INDEX.md`, `core/types`, `core/file`, `core/stock`, `core/sim`, `ui/paths-panel` docs updated; `VERSION`, `package.json`, README badge set to 0.12.0. Validation: `npm test` 155/155 passed, `npm run build` ok; headless Chrome: library opened, MDF chosen (saved in the project), «A V 90° Ø12» picked → V-carve, 90°, 21 200 rpm, 6000 mm/min (capped); aluminium «Piana Ø6 1T» → profile, 10 600 rpm, 530 mm/min, plunge 110, pass 1.2; no errors.

## [0.11.0] - 2026-11-02

### Added
- **V-carve** toolpath (Percorsi, new button): engraving with a V bit — inward contours every «Passo» mm, each as deep as needed for the bit to touch the edge at the surface (depth = distance ÷ tan(half angle)), so narrow strokes come to a sharp V and wider ones go down to «Tot.» (maximum depth) and are then cleared flat. «Angolo V» is the bit's included angle (60° default). Works on text, letters with holes and any closed vectors.
- **V-carve**: one letter (piece) at a time, each contour linked to the next by a short feed instead of going up to safe Z: on 30 mm Arial text «ArtForge» rapids drop from 10.4 m to 2.1 m, estimated time from 16:37 to 13:51.
- **Simulation / 3D**: V bits carve a cone (`core/stock.carve` with `vTan`), so the 3D view shows real V grooves.
- **Core**: `components` (pieces of an area with their holes), `startNear`.

### Notes
- **File format**: new kind `vcarve`, params `vAngle`, `vStep`; `FILE_VERSION` stays 1.
- **Docs/Test**: `core/types`, `core/file`, `core/toolpath`, `core/stock`, `core/sim`, `ui/paths-panel` docs and `docs/INDEX.md` updated; new `tests/vcarve.test.ts` (depth law, maximum depth, links, file round trip, V groove and cone carving, components); `VERSION`, `package.json`, README badge set to 0.11.0. Validation: `npm test` 147/147 passed, `npm run build` ok; headless Chrome: Arial text → V-carve (Ø12, 60°, max 4 mm) → 3D view shows the engraved V letters; no errors.

## [0.10.6] - 2026-11-02

### Fixed
- **Serie**: the dashed preview disappeared as soon as the pointer left the drawing area (e.g. to change Raggio or N in the panel). Leaving the canvas told the «Crea oggetto 2D» panel to drop its hover preview whatever tool was on, and with a shape like Poligono chosen there it cleared every preview. Now only an insertion tool's hover preview goes away, and never during Serie or Sposta.
- **Docs/Test**: `ui/editor` doc updated; `VERSION`, `package.json`, README badge set to 0.10.6. Validation: `npm test` 140/140 passed, `npm run build` ok; headless Chrome with Poligono chosen in «Crea oggetto 2D»: circular series preview of 6 items kept after the pointer moves over the sidebar; no errors.

## [0.10.5] - 2026-11-02

### Changed
- **Serie / Sposta**: while the Serie panel is open or the move tool is on, the selection shows only its outline — no bounding box, scale handles, rotate handle or quotes — and its handles cannot be dragged by mistake; they come back when the panel closes.
- **Docs/Test**: `ui/editor`, `ui/series-panel` docs updated; `VERSION`, `package.json`, README badge set to 0.10.5. Validation: `npm test` 140/140 passed, `npm run build` ok; headless Chrome: circular series open → no handles (screenshot), closed → flag off; no errors.

## [0.10.4] - 2026-11-02

### Fixed
- **Serie circolare**: clicking the centre near the object snapped to the object's own centre and all copies piled up on it. New **Raggio** field: the distance of the object from the centre of the series — filled in with the current distance (or with the object's size when the centre falls on the object itself), and the object is moved to the typed radius.

### Added
- **Serie circolare**: «Ruota» option — copies turn with the circle (default) or all stay upright.
- **Core**: `polarSeries` in `core/ops` (radius, upright copies), with tests.
- **Docs/Test**: `core/ops`, `ui/series-panel` docs updated; `VERSION`, `package.json`, README badge set to 0.10.4. Validation: `npm test` 140/140 passed, `npm run build` ok; headless Chrome: centre clicked on the rectangle's own centre → radius 73.2 instead of 0, radius 45 typed, 5 copies around, series created (6 shapes); no errors.

## [0.10.3] - 2026-11-02

### Changed
- **Serie**: new circular array icon (six dots on a circle around a centre cross; the old one read as a dashed square); the rectangular and circular array icons are now in the left toolbar in normal mode too, not only in compact mode.
- **Docs/Test**: `ui/shell` doc updated; `VERSION`, `package.json`, README badge set to 0.10.3. Validation: `npm test` 136/136 passed, `npm run build` ok; headless Chrome: both array icons shown in the normal-mode toolbar (screenshot checked).

## [0.10.2] - 2026-11-02

### Fixed
- **Serie circolare**: the centre started at the selection's own centre, so a single object only spun in place and the copies piled up on it (and opening the panel before selecting left the centre empty, i.e. at 0,0). Opening «Circolare» now asks for the centre on the drawing right away (snaps on; Esc keeps the page centre); Cx/Cy can still be typed and «Clic…» picks it again.
- **Docs/Test**: `ui/series-panel` doc updated; `VERSION`, `package.json`, README badge set to 0.10.2. Validation: `npm test` 136/136 passed, `npm run build` ok; headless Chrome (compact mode): rectangle selected, circular series opened from the toolbar, centre clicked below it, 5 copies previewed around that point and created; no errors.

## [0.10.1] - 2026-11-02

### Changed
- **Sposta**: its parameters are in a contextual panel that appears while the tool is on (also from the compact toolbar): ΔX, ΔY with «Sposta di ΔX, ΔY» to move by typed values, «Copie» for a series; the two-click move on the drawing works as before.
- **Serie**: the Rettangolare / Circolare icons open a contextual «Serie» panel — type, columns/rows/Δx/Δy or N/degrees/centre (starts at the selection centre, «Clic…» picks it on the drawing) — with a dashed preview that follows every change; «Crea serie» adds the copies. Replaces the always-visible «Matrice» fields and the centre menu in Selezione.

### Notes
- **Docs/Test**: new `docs/modules/ui/series-panel.md`; `docs/INDEX.md`, `ui/shell`, `ui/editor` docs updated; `VERSION`, `package.json`, README badge set to 0.10.1. Validation: `npm test` 136/136 passed, `npm run build` ok; headless Chrome in compact mode: Sposta panel shown with the tool, move by ΔX 15; circular series panel from the toolbar icon, preview of 5 copies, created; no errors.

## [0.10.0] - 2026-11-02

### Added
- **Sposta** (Modifica vettori, left toolbar, key M): click a base point, then where it goes; both snap to endpoints, midpoints, centres and intersections. Distance and angle can be typed in the fields on the drawing, Shift keeps it horizontal/vertical. With «Copie (Sposta)» > 0 (Selezione → Trasforma) the originals stay and a series of N copies is left, one every move — a linear repetition.
- **Matrice polare**: centre to choose — a point clicked on the drawing (with snaps; default), the selection centre or the page centre (before: always the page centre).
- **UI**: icons for Sposta and the two arrays, so they also appear in the compact toolbar (group «Matrice»).

### Notes
- **Docs/Test**: `ui/editor`, `ui/shell` docs updated; `VERSION`, `package.json`, README badge set to 0.10.0. Validation: `npm test` 136/136 passed, `npm run build` ok; headless Chrome: move by snapped corner (48.8 mm right), 2 copies in series, circular array of 4 around a clicked centre; no errors. No new unit tests: the geometry (`move`, `polarArray`) was already covered, the new code is editor interaction.

## [0.9.1] - 2026-11-02

### Added
- **UI**: compact mode — a toggle at the right of the sidebar tabs. Every command becomes a small icon in the left toolbar (two columns, grouped: drawing and Testo, editing, transform, align, distribute, shapes; the tooltip keeps each name); the sidebar keeps only data entry (create and text panels, position and size, angle, align reference, arrays, project, toolpaths). Remembered in the browser.

### Changed
- **Testo**: the section is hidden until the «Testo» button (Disegna or the left toolbar) is pressed; the same button or «Chiudi» hides it again.

### Fixed
- **Percorsi**: the Delete key deletes the selected toolpaths again (broken since 0.4.0: the tab-count field had the same id as the sidebar tab bar, now `tabn`).
- **Docs/Test**: `ui/shell`, `ui/paths-panel` docs updated; `VERSION`, `package.json`, README badge set to 0.9.1. Validation: `npm test` 136/136 passed, `npm run build` ok; headless Chrome: compact mode (21 command icons in 5 groups, all visible in a 713 px high window), Testo show/hide, Delete on a toolpath (1 → 0); no app errors.

## [0.9.0] - 2026-11-02

### Added
- **Testo** (Assistente): text on one or more lines turned into closed vectors, ready for profiles, pockets and engraving. Fonts from the computer («Sistema», Chrome/Edge, asks permission) or from a `.ttf`/`.ttc` file («Apri…»); capital height in mm, letter spacing, line alignment; inserted centred on the page. Accented letters work. A «Testo» button (Disegna grid and left toolbar) opens the section with the cursor in the text. The project keeps the vectors, not the font.
- **File**: SVG import (Inkscape, Illustrator…) from «Importa» or by dropping the file on the window: paths with curves and arcs, rectangles (rounded too), circles, ellipses, lines, polylines, polygons, groups and transforms; real size from the SVG's mm/cm/in/px units.
- **Core**: `core/font` (TrueType reader, text layout), `core/svg` (SVG reader without a DOM).
- **UI**: `ui/text-panel`; import errors are now reported in the status bar instead of failing silently.

### Notes
- Not supported: `.otf` fonts with CFF outlines (clear message), kerning; in SVG `<use>`, text, images and CSS classes.
- **Docs/Test**: new `docs/modules/core/font.md`, `core/svg.md`, `ui/text-panel.md`, `tests/font.test.ts`, `tests/svg.test.ts`; `docs/INDEX.md`, `ui/shell`, `ui/project` docs updated; `VERSION`, `package.json`, README badge set to 0.9.0. Validation: `npm test` 136/136 passed, `npm run build` ok; app driven in headless Chrome: SVG imported (triangle, line, circle, rounded square in place), Arial loaded from file, two centred lines with «è» inserted; no errors. «Sistema» (font permission) not testable headless.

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
