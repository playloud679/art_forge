# core/toolpath

**Source:** `src/core/toolpath.ts`, `src/core/toolpaths.ts` · **Tests:** `tests/core.test.ts`, `tests/faces.test.ts`, `tests/toolpaths.test.ts`, `tests/tabs.test.ts`, `tests/cutting.test.ts`

Toolpath generation from vectors.

`toolpath.ts`:
- `offsetPolys(polys, delta)` — round-join Clipper offset in mm (+ grows, − shrinks); `toC`/`fromC` scale ×1000.
- `depthLevels(depth, pass)` — Z levels for multiple passes.
- `regionOf(polys, intersect|union|evenodd)`, `hasNesting`, `effectiveMulti` — how several figures combine. `auto`: nested figures → even-odd (area between); otherwise pocket → even-odd, profile → each separately.
- `generate(shapes, params)` → `Toolpath`. Drill = centroid (or first point of an open shape) per shape, peck drilling: one plunge per pass depth, rapid out to safe Z, rapid back down to `PECK_CLEAR` (0.5 mm) above the bottom already drilled; pocket = concentric inward rings by `stepover × diameter`; profiles offset by ±r, holes (clockwise) offset the opposite way so the tool stays on the same side of the material. **Direction** (`orient`, spindle clockwise): climb (default) keeps the wall on the right of the travel, conventional on the left; the wall is outside a pocket boundary ring (counter-clockwise) and inside an island ring, and for profiles outside a ring that shrank from its contour; profiles on the line keep the drawing's direction. **Allowance** (profiles out/in, pockets): roughing rings are offset `allowance` further from the wall, then one finishing lap at full depth (straight plunge) on the exact offset; with tabs the roughing rings lift at the finishing lap's tab centres (nearest point), so the finishing lap never cuts through a tab. Every contour pass ends with a vertical retract to `safeZ`, so sideways rapids always travel at safe Z (protected by `tests/tabs.test.ts`).
- `ringMoves` walks a contour by arc length. **Ramp** (`ramp`, closed contours, profiles and pockets): plunge only to the previous level (or the surface), descend linearly over `ramp` mm along the contour, then a full lap at depth that re-cuts the ramped stretch; a ramp longer than the contour is limited to one lap. **Tabs** (`tabs`, profiles only): `tabIntervals(L, n, width, Ø)` places n intervals of width + Ø evenly along the contour (none if they do not fit); on passes deeper than `−depth + tabHeight` the tool lifts vertically to that Z over each interval. Tabs are ignored when `tabHeight ≥ depth`.

`toolpaths.ts`: document-level helpers — `KIND_LABEL` (Italian UI labels), `toolName`, `defaultName`, `makeToolpath` (snapshots source vectors), `movesOf`, `originOf(page)` (machine zero in ArtForge coordinates), `toRuntime(defs, origin)` (moves relative to the machine zero), `jobOf(defs, page)` (work size; material height = thickness when a page is given, else the deepest cut; safe Z in machine coordinates).

**Depends on:** `core/faces`, `core/ops`, `clipper-lib`.
