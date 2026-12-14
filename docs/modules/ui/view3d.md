# ui/view3d

**Source:** `src/ui/view3d.ts` · **Tests:** `tests/toolmesh.test.ts` (tool geometry; drawing is a browser check)

`View3D(canvas)` — 3D view of a `core/stock` block with WebGL2, no libraries. The constructor throws (with a message for the user) when WebGL2 is missing.

- `show(stock, tool)` — upload the heights (whole buffer; index buffer rebuilt only for a new stock) and draw; `tool` = tip position plus `ToolLook` (`r`, `vTan?`, `ball?`, `drill?`, `flutes?`, `fluteLen?` — from the `SimPath` of the current toolpath). The tool mesh is rebuilt only when the cutter changes. `draw()` redraws (also on resize).
- `toolMesh(look, n = 32)` → `{v, fl}`: the real cutter as a solid of revolution in mm, tip at the origin — flat end, hemisphere (ball), cone of the V angle (height r / vTan), 118° point (drill) — then the fluted body (flute length `fl`: the tool's `fluteLen` when given, else 3 × Ø within 4–30 mm; the cone for a V bit; 6 × Ø within 6–40 mm for a drill) and 25 mm of shank (3.175 mm for Ø ≤ 3.2, 6 mm for Ø ≤ 6, else the cutting Ø; V bits and drills keep their Ø). `FS_TOOL` darkens `flutes` (default 2) helical bands on the fluted part — 30° helix, straight on a V bit — and shades the shank slightly darker.
- The heights live in an `R32F` texture (`texImage2D` for a new stock, `texSubImage2D` after carving); grid vertices have no attributes: x, y from `gl_VertexID`, z and the four neighbours from `texelFetch`, which give a smooth normal (central differences). Floors and slopes are lit with it per pixel; steep faces (|n.z| ≤ 0.3: walls, block sides) use the flat normal from screen-space derivatives, so edges stay sharp; the material darkens with depth; fragments at the bottom (−t) are discarded, so through cuts show as holes.
- Camera: orbit around the block centre, Z up. Drag = rotate, wheel = zoom, double click = initial view.

Manual check (or headless Chrome with SwiftShader importing the modules from the dev server): a pocket, a through profile with tabs and the tool show; flat, ball nose and V bit toolpaths each show their own cutter shape; `gl.getError()` is 0.

**Depends on:** `core/stock` (types), `core/types`.
