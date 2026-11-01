# ui/view3d

**Source:** `src/ui/view3d.ts` · **Tests:** none (browser check)

`View3D(canvas)` — 3D view of a `core/stock` block with WebGL2, no libraries. The constructor throws (with a message for the user) when WebGL2 is missing.

- `show(stock, tool)` — upload the heights (whole buffer; index buffer rebuilt only for a new stock) and draw; `tool` = tip position and radius, drawn as a grey cylinder. `draw()` redraws (also on resize).
- Grid vertices carry only their height; x, y come from `gl_VertexID`. Flat shading from screen-space derivatives; the material darkens with depth; fragments at the bottom (−t) are discarded, so through cuts show as holes.
- Camera: orbit around the block centre, Z up. Drag = rotate, wheel = zoom, double click = initial view.

Manual check (or headless Chrome with SwiftShader importing the modules from the dev server): a pocket, a through profile with tabs and the tool show; `gl.getError()` is 0.

**Depends on:** `core/stock` (types), `core/types`.
