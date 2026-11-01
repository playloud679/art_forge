# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
