<p align="center"><img src="docs/logo.svg" alt="art_forge — 2D CAD/CAM for CNC routers" width="320"></p>

# ArtForge (`art_forge`)

![version](https://img.shields.io/badge/version-0.29.0-blue.svg) ![stage](https://img.shields.io/badge/stage-alpha-orange.svg)

A free 2D CAD/CAM for CNC routers in the browser: draw 2D vectors, turn them into milling toolpaths and G-code, with a classic desktop-CAD way of working that will feel familiar to ArtCAM users. Builds to one self-contained `dist/index.html` that also runs from disk (`file://`).

**Try it:** https://playloud679.github.io/art_forge/ — a desktop browser is recommended (built from `main` by `.github/workflows/pages.yml` at every push; tests must pass).

**Manual:** [`docs/MANUAL.md`](docs/MANUAL.md) ([PDF](docs/MANUAL.pdf)), from the first job to G-code and machine zero.

![A rectangle cut with an outside profile: toolpath list, G-code and the 3D simulation](docs/screenshot.png)

## ArtCAM compatibility

ArtForge reads ArtCAM post-processor (`.con`) files, so a machine set up for ArtCAM keeps its post. All code, post-processors and artwork in this repository are ArtForge's own. ArtCAM is a trademark of Autodesk, Inc.; ArtForge is an independent project, not affiliated with or endorsed by Autodesk.

## Commands

```bash
npm install
npm run dev     # dev server
npm test        # Vitest suite (tests/)
npm run build   # type-check + single-file build to dist/index.html
```

## Scripting API

> **For testing and automation, not for end users.** `window.artforge` exists for automated tests (Playwright), scripted automation and AI agents. While art_forge is in alpha it may change without notice, including in incompatible ways.

The page exposes `window.artforge` (console, Playwright, browser extensions): draw, build toolpaths with cutting data from tool + material, order them for machining, get G-code. Everything lands in the open document and is undoable. See [`docs/modules/ui/api.md`](docs/modules/ui/api.md).

```js
artforge.page({ w: 400, h: 300, t: 18, mat: 'mdf' })
const part = artforge.rect({ x: 10, y: 10, w: 180, h: 120, radius: 5 })
artforge.toolpath({ kind: 'profile-out', shapes: part, tool: 'Flat Ø6 2F', depth: 18, tabs: 4, tabWidth: 6, tabHeight: 2 })
artforge.optimize()
const nc = artforge.gcode('gcode_mm')
```

## Layout

- `src/core/` — geometry, toolpath generation, post-processing, project file (pure, unit-tested)
- `src/ui/` — canvas editor and panels
- `src/postp/` — post-processors in ArtCAM `.con` format written for ArtForge (G-code mm/inch, GRBL, Mach3/LinuxCNC, HPGL), bundled into the page. Your machine's own `.con` files (e.g. from an ArtCAM install) can be imported in *Toolpaths → G-code → Import .con…* or with `artforge.addPost()`; they are kept in the browser.
- `docs/MANUAL.md` — user manual
- `docs/INDEX.md` — module map; read before the source

## Project status

- **Lifecycle stage:** Alpha (`0.x.y`). Leaving Alpha requires: all toolpath kinds validated on a real machine with at least one post-processor, project file format frozen, browser checks of the UI documented.
- **Branching:** trunk-based on `main`; task branches for multi-day work, file-format changes and experiments.
- **Standard:** [`GOLDEN_STD.md`](GOLDEN_STD.md) 1.9.0 from [playloud679/dev_standards](https://github.com/playloud679/dev_standards), addendum [`UI_VISUAL_RESTRAINT`](addenda/UI_VISUAL_RESTRAINT.md). Agent rules in [`AGENTS.md`](AGENTS.md).
