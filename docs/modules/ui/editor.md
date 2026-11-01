# ui/editor

**Source:** `src/ui/editor.ts` · **Tests:** none (browser check)

`Editor` — the canvas: view transform (`w2s`/`s2w`, `fit`, wheel zoom), tools (`Tool`: select, node, polyline, rect, rectc, circle, ellipse, polygon, star, arc, fillet, chamfer, offset), selection with move/scale/rotate handles and marquee, snapping (grid, endpoints/midpoints/centres, alignment guides, `step` and angle rounding), live dimensions, area picking for toolpaths (`setAreaPick`), keyboard shortcuts, and `render()` including mm rulers.

Collaborators plug in through `OpApi` (fillet/chamfer/offset preview and apply) and `PlaceApi` (stepwise insertion from the create panel). Colours come from CSS variables in `index.html`.

**Depends on:** `core/doc`, `core/ops`, `core/create`, `core/faces`, `core/entry`, `core/dims`, `ui/entry`.
