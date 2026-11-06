# ArtForge (`art_forge`)

![version](https://img.shields.io/badge/version-0.14.5-blue.svg) ![stage](https://img.shields.io/badge/stage-alpha-orange.svg)

Browser app for 2D vectors and CNC milling toolpaths, modelled on ArtCAM's 2D workflow. Builds to one self-contained `dist/index.html` that also runs from disk (`file://`).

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
artforge.toolpath({ kind: 'profile-out', shapes: part, tool: 'Piana Ø6 2T', depth: 18, tabs: 4, tabWidth: 6, tabHeight: 2 })
artforge.optimize()
const nc = artforge.gcode('gcode_mm')
```

## Layout

- `src/core/` — geometry, toolpath generation, post-processing, project file (pure, unit-tested)
- `src/ui/` — canvas editor and panels
- `src/postp/` — ArtCAM-format post-processors (`.con`), bundled into the page
- `docs/INDEX.md` — module map; read before the source

## Project status

- **Lifecycle stage:** Alpha (`0.x.y`). Leaving Alpha requires: all toolpath kinds validated on a real machine with at least one post-processor, project file format frozen, browser checks of the UI documented.
- **Branching:** trunk-based on `main`; task branches for multi-day work, file-format changes and experiments.
- **Standard:** [`GOLDEN_STD.md`](GOLDEN_STD.md) 1.7.0 from [playloud679/dev_standards](https://github.com/playloud679/dev_standards), addendum [`UI_VISUAL_RESTRAINT`](addenda/UI_VISUAL_RESTRAINT.md). Agent rules in [`AGENTS.md`](AGENTS.md).
