# core/dims

**Source:** `src/core/dims.ts` · **Tests:** `tests/dims.test.ts`

Dimension annotations (`Dim`: linear, radius, angle, label) in world coordinates for the shapes being created or selected. `off` on a linear dim is a screen-pixel offset; the editor draws them. One builder per shape (`rectDims`, `circleDims`, `ellipseDims`, `polygonDims`, `starDims`, `arcDims`, `polylineDims`, `bboxDims`). `f(v)` formats to at most 2 decimals.

**Depends on:** `core/ops`.
