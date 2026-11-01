# core/toolpath

**Source:** `src/core/toolpath.ts`, `src/core/toolpaths.ts` · **Tests:** `tests/core.test.ts`, `tests/faces.test.ts`, `tests/toolpaths.test.ts`, `tests/tabs.test.ts`

Toolpath generation from vectors.

`toolpath.ts`:
- `offsetPolys(polys, delta)` — round-join Clipper offset in mm (+ grows, − shrinks); `toC`/`fromC` scale ×1000.
- `depthLevels(depth, pass)` — Z levels for multiple passes.
- `regionOf(polys, intersect|union|evenodd)`, `hasNesting`, `effectiveMulti` — how several figures combine. `auto`: nested figures → even-odd (area between); otherwise pocket → even-odd, profile → each separately.
- `generate(shapes, params)` → `Toolpath`. Drill = centroid (or first point of an open shape) per shape; pocket = concentric inward rings by `stepover × diameter`; profiles offset by ±r, holes (clockwise) offset the opposite way so the tool stays on the same side of the material. Every contour pass ends with a vertical retract to `safeZ`, so sideways rapids always travel at safe Z (protected by `tests/tabs.test.ts`).
- `ringMoves` walks a contour by arc length. **Ramp** (`ramp`, closed contours, profiles and pockets): plunge only to the previous level (or the surface), descend linearly over `ramp` mm along the contour, then a full lap at depth that re-cuts the ramped stretch; a ramp longer than the contour is limited to one lap. **Tabs** (`tabs`, profiles only): `tabIntervals(L, n, width, Ø)` places n intervals of width + Ø evenly along the contour (none if they do not fit); on passes deeper than `−depth + tabHeight` the tool lifts vertically to that Z over each interval. Tabs are ignored when `tabHeight ≥ depth`.

`toolpaths.ts`: document-level helpers — `KIND_LABEL` (Italian UI labels), `toolName`, `defaultName`, `makeToolpath` (snapshots source vectors), `movesOf`, `toRuntime`, `jobOf(defs, thickness)` (work size; material height = thickness when given, else the deepest cut).

**Depends on:** `core/faces`, `core/ops`, `clipper-lib`.
