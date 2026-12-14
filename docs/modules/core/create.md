# core/create

**Source:** `src/core/create.ts` · **Tests:** `tests/create.test.ts`

Parametric shape constructors and vector editing used by the "Create 2D object" panel.

- `arcSteps(r, sweep)` — segment count keeping chord error < 0.01 mm (max 720).
- Shapes: `rectangle` (radius, invert corners, angle), `circle`, `ellipse`, `polygon`, `star`, `polylineShape`.
- Arcs: `arcSwept(c, s, e, cw)`, `arcFitted(s, e, m)` (through three points); return `null` for degenerate input.
- `nextPoint(prev, abs|polar|delta, a, b)` — polyline coordinate entry.
- Editing: `fillet`, `chamfer` (optionally only on chosen nodes; return `skipped` count of corners that did not fit), `offsetVectors(dir, corner)`, `createBorder`, `toCircles`, `toRectangles`.

Angles in degrees at this API. **Depends on:** `core/ops`, `clipper-lib`.
