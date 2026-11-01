# core/toolpath

**Source:** `src/core/toolpath.ts`, `src/core/toolpaths.ts` · **Tests:** `tests/core.test.ts`, `tests/faces.test.ts`, `tests/toolpaths.test.ts`

Toolpath generation from vectors.

`toolpath.ts`:
- `offsetPolys(polys, delta)` — round-join Clipper offset in mm (+ grows, − shrinks); `toC`/`fromC` scale ×1000.
- `depthLevels(depth, pass)` — Z levels for multiple passes.
- `regionOf(polys, intersect|union|evenodd)`, `hasNesting`, `effectiveMulti` — how several figures combine. `auto`: nested figures → even-odd (area between); otherwise pocket → even-odd, profile → each separately.
- `generate(shapes, params)` → `Toolpath`. Drill = centroid (or first point of an open shape) per shape; pocket = concentric inward rings by `stepover × diameter`; profiles offset by ±r, holes (clockwise) offset the opposite way so the tool stays on the same side of the material. Always ends with a rapid to `safeZ`.

`toolpaths.ts`: document-level helpers — `KIND_LABEL` (Italian UI labels), `toolName`, `defaultName`, `makeToolpath` (snapshots source vectors), `movesOf`, `toRuntime`, `jobOf`.

**Depends on:** `core/faces`, `core/ops`, `clipper-lib`.
