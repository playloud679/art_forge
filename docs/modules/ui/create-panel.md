# ui/create-panel

**Source:** `src/ui/create-panel.ts` · **Tests:** none (browser check)

`mountCreatePanel(doc, ed)` — the "Create 2D object" / Assistant panel: a declarative field list per shape/tool, preview on the canvas, creation through `core/create`, dimensions through `core/dims`, `syncMouse()` — mouse drawing takes the polygon sides, star points and radius ratio (inner/outer) and rectangle corner radius from this panel's values (there is no separate setting), and the `OpApi`/`PlaceApi` implementations for fillet, chamfer, offset and stepwise placement.

**Depends on:** `core/create`, `core/dims`, `core/ops`, `ui/editor`.
