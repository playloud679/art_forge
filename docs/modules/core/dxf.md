# core/dxf

**Source:** `src/core/dxf.ts` · **Tests:** none

`parseDxf(text)` → `Shape[]`: (LW)POLYLINE, LINE, ARC, CIRCLE; arcs and circles linearized (circle: 72 segments). Other entities are ignored. Export lives in `core/ops.toDxf`.

**Depends on:** `dxf-parser`.
