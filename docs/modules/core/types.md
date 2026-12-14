# core/types

**Source:** `src/core/types.ts`, `src/core/clipper.d.ts`

Shared data types; no runtime code. `clipper.d.ts` declares the untyped `clipper-lib` module.

- `Pt`, `Poly` (= `Pt[]`), `Page {w,h,t,xy?,z0?}` — millimetres, Y up; `mat` = material id (`core/tools`); `t` = material thickness, the top of the material is Z 0. `xy` (`OriginXY`: `bl` default, `br`, `tl`, `tr`, `c`) and `z0` (`top` default, `bottom`) only move the zero of the exported G-code.
- `Shape {id, pts, closed, color?}` — a vector. `id` is unique in the document (see `ops.newId`).
- `Tool` (`shape?: ToolShape` flat/ball/vbit/drill — flat when absent —, `flutes?`, `angle?` for V bits; from the library since 0.12.0), `OpKind` (`profile-out|profile-in|profile-on|pocket|drill`), `MultiMode`, `OpParams` — machining settings. `depth` is positive below the surface; `stepover` is a fraction of the tool diameter. Optional `ramp` (mm along the contour), `tabs` (count), `tabWidth` (material bridge, mm), `tabHeight` (mm above the final depth), `overcut` (profiles: mm below `depth`, tabs unchanged); absent = plunge, no tabs (new toolpaths get a ramp by default, see `core/toolpath.rampFor`). `dir` (`climb` default / `conv`), `allowance` (side allowance, mm; absent = none), `finishDir` (direction of the finishing laps when different) and `springPass` (one more full-depth lap on the finished contour). `Tool.fluteLen?` cutting length (mm; absent = `core/tools.fluteLength` default). `strategy?` (`'z'` default / `'xy'`, pockets and profiles out/in) and `xyStep?` (sideways step, mm) choose layered passes or full-flute side steps (`core/toolpath`). `OpKind` `vcarve` uses `vAngle` (V bit included angle, 60° default) and `vStep` (contour step, 0.1 mm default); its `depth` is the maximum depth.
- `Move {kind: rapid|feed|plunge, x,y,z}`, `Toolpath {name, tool, moves}` — runtime output.
- `ToolpathDef` — a toolpath as stored in the document: params plus a snapshot of its source vectors.

**Invariant:** changing these shapes changes the project file format → update `core/file` and `FILE_VERSION`.
