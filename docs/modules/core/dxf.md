# core/dxf

**Source:** `src/core/dxf.ts` · **Tests:** `tests/dxf.test.ts`

`parseDxf(text)` → `Shape[]` — a self-contained reader for ASCII DXF (no library since 0.17.0). The file is read as (group code, value) line pairs, CR LF or LF, up to `EOF`; only the `ENTITIES` section counts.

| Entity | Codes read | Result |
|---|---|---|
| `LINE` | 10/20 start, 11/21 end | open, 2 points |
| `CIRCLE` | 10/20 centre, 40 radius | closed, 72 segments |
| `ARC` | 10/20, 40, 50/51 start/end angle in degrees, counter-clockwise | open, its share of 72 segments, at least 8 |
| `LWPOLYLINE` | 70 bit 1 closed, 10/20 per vertex, 42 bulge per vertex | bulges become arcs (`bulge = tan(θ/4)`, positive = counter-clockwise), also from the last vertex back to the first when closed |
| `POLYLINE` | 70 bit 1 closed; its `VERTEX` entities (10/20, 42) up to `SEQEND` | as `LWPOLYLINE` |

Extrusion 230 < 0 (AutoCAD's mirrored arcs and polylines) negates X. Other entities (`SPLINE`, `ELLIPSE`, `INSERT` block references, text…) and the `BLOCKS` section are ignored; Z is ignored. A file whose group codes are not numbers (binary DXF) throws `not a DXF text file`. Ids come from a module counter; callers that need document ids remap them (`ui/api`). Export lives in `core/ops.toDxf` (LWPOLYLINE only) and reads back exactly.

**Validation:** `npx vitest run tests/dxf.test.ts` — each entity, short-way arcs across 0°, bulges both ways, old-style polylines with CR LF, extrusion mirror, sections and unknown entities, round trip with `toDxf`, binary refused.

**Depends on:** `core/types` only.
