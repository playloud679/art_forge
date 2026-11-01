# core/types

**Source:** `src/core/types.ts`, `src/core/clipper.d.ts`

Shared data types; no runtime code. `clipper.d.ts` declares the untyped `clipper-lib` module.

- `Pt`, `Poly` (= `Pt[]`), `Page {w,h,t}` — millimetres, Y up; `t` = material thickness, the top of the material is Z 0.
- `Shape {id, pts, closed, color?}` — a vector. `id` is unique in the document (see `ops.newId`).
- `Tool`, `OpKind` (`profile-out|profile-in|profile-on|pocket|drill`), `MultiMode`, `OpParams` — machining settings. `depth` is positive below the surface; `stepover` is a fraction of the tool diameter. Optional `ramp` (mm along the contour), `tabs` (count), `tabWidth` (material bridge, mm), `tabHeight` (mm above the final depth); absent = plunge, no tabs.
- `Move {kind: rapid|feed|plunge, x,y,z}`, `Toolpath {name, tool, moves}` — runtime output.
- `ToolpathDef` — a toolpath as stored in the document: params plus a snapshot of its source vectors.

**Invariant:** changing these shapes changes the project file format → update `core/file` and `FILE_VERSION`.
