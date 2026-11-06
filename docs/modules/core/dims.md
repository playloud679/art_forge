# core/dims

**Source:** `src/core/dims.ts` · **Tests:** `tests/dims.test.ts`

Dimension annotations (`Dim`: linear, radius, angle, label) in world coordinates for the shapes being created or selected. `off` on a linear dim is a screen-pixel offset; the editor draws them. One builder per shape (`rectDims`, `circleDims`, `ellipseDims`, `polygonDims`, `starDims`, `arcDims`, `polylineDims`, `bboxDims`). `f(v)` formats to at most 2 decimals.

Editing (`editable`, `dimValue`, `editDim(dims, i, v, shapes)`): a length quote stretches the shapes along a→b with `a` fixed; with `keep` (set by `rectDims` to the corner radius) the far half slides instead, so the rounded corners keep their shape and a value below 2 × radius is refused. A radius quote moves radially the points at that distance from the centre: whole circle or arc, polygon corners, outer or inner star points. The other quotes follow (a stretch drops free radius quotes, since the shape has no single radius any more); null for angles, plain labels, a rectangle's corner radius (`fixed`) and values ≤ 0.

**Depends on:** `core/ops`.
