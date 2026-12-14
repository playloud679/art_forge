# core/ops

**Source:** `src/core/ops.ts` · **Tests:** `tests/core.test.ts`, `tests/ops.test.ts`

Pure geometry on `Shape[]`. Every function returns new shapes; inputs are not mutated.

- Ids: `newId()` (global counter starting at 1 000 000), `reserveIds(max)` after loading a file so new ids never collide.
- Build/copy: `mk`, `clone`, `rectShape`, `ellipseShape`, `polygonShape`. `mk` (which every `core/create` primitive uses) refuses points that are not finite numbers.
- `assertFinite(shapes)` — throws `invalid geometry: vector N has a point that is not a finite number (x …, y …)` for a NaN or ±Infinity coordinate (since 0.25.1); `mk` and every way into `core/doc` call it.
- Bounds: `bboxOfPts`, `bboxOf` (`null` for empty input), `centerOf`.
- Transforms: `mapShapes`, `move`, `rotate` (radians), `scale`, `mirror`, `align`, `distribute`, `rectArray`, `polarArray`, `polarSeries(shapes, c, n, deg, radius, rotateItems)` (circular series: n items original included; radius > 0 first moves the original to that distance from c — straight up when it sits on c —; `rotateItems` false keeps copies upright; returns the moved original with its ids and the new copies), `reverse`.
- Clipper-based: `booleanOp(union|subtract|intersect|xor)`, `offsetShape`; coordinates are scaled ×1000 to integers.
- `join(tol=0.01)` chains open polylines whose endpoints meet.
- Hit tests: `distToSegment`, `pointInPoly`.
- Crossings: `segIntersect(a,b,c,d)` (ends included; parallel or collinear → `null`), `crossingsNear(segs, p, tol)` — filters the segments passing within `tol` of `p`, then tests only those pairs, so the cost per mouse move stays linear in the segment count. Export: `toDxf`.

**Depends on:** `clipper-lib`, `core/toolpath` (`offsetPolys`).
