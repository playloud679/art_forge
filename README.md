<p align="center"><img src="docs/logo.svg" alt="art_forge — 2D CAM for CNC routers" width="320"></p>

# ArtForge (`art_forge`)

![version](https://img.shields.io/badge/version-0.17.7-blue.svg) ![stage](https://img.shields.io/badge/stage-alpha-orange.svg)

An open-source **clone of ArtCAM's 2D workflow**: a browser app for 2D vectors and CNC milling toolpaths, with the look and the way of working of ArtCAM, which Autodesk stopped selling in 2018. Builds to one self-contained `dist/index.html` that also runs from disk (`file://`).

**Try it:** https://playloud679.github.io/art_forge/ — a desktop browser is recommended (built from `main` by `.github/workflows/pages.yml` at every push; tests must pass).

![A rectangle cut with an outside profile: toolpath list, G-code and the 3D simulation](docs/screenshot.png)

## Relationship to ArtCAM

ArtForge reimplements ArtCAM's 2D workflow and look from scratch: no ArtCAM code, files or artwork is included (the colours were measured from screenshots; the post-processors in `src/postp/` were written for ArtForge). It reads the ArtCAM post-processor (`.con`) files you already have. ArtCAM is a trademark of Autodesk, Inc.; ArtForge is an independent project, not affiliated with or endorsed by Autodesk.

## Commands

```bash
npm install
npm run dev     # dev server
npm test        # Vitest suite (tests/)
npm run build   # type-check + single-file build to dist/index.html
```

## Scripting API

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
- `docs/INDEX.md` — module map; read before the source

## Project status

- **Lifecycle stage:** Alpha (`0.x.y`). Leaving Alpha requires: all toolpath kinds validated on a real machine with at least one post-processor, project file format frozen, browser checks of the UI documented.
- **Branching:** trunk-based on `main`; task branches for multi-day work, file-format changes and experiments.
- **Standard:** [`GOLDEN_STD.md`](GOLDEN_STD.md) 1.9.0 from [playloud679/dev_standards](https://github.com/playloud679/dev_standards), addendum [`UI_VISUAL_RESTRAINT`](addenda/UI_VISUAL_RESTRAINT.md). Agent rules in [`AGENTS.md`](AGENTS.md).
