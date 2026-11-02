# ui/editor

**Source:** `src/ui/editor.ts` · **Tests:** none (browser check)

`Editor` — the canvas: view transform (`w2s`/`s2w`, `fit`, wheel zoom), tools (`Tool`: select, node, polyline, rect, rectc, circle, ellipse, polygon, star, arc, fillet, chamfer, offset), selection with move/scale/rotate handles and marquee, snapping (grid, endpoints/midpoints/centres, intersections between any two segments of lines, polylines, arcs and outlines — including the polyline being drawn, but not the point it continues from — alignment guides, `step` and angle rounding), the G-code machine zero (small X/Y axes at `originOf(doc.page)`), toolpath drawing (cutting moves, dotted rapids of the selected one, thick bars over tab stretches — between a vertical lift and the next vertical drop), the simulation (`sim`: moves below the surface stroked as wide as the tool, translucent, up to the current time, and the tool as a circle — filled while it cuts — from `core/sim.toolAt`), live dimensions, area picking for toolpaths (`setAreaPick`), keyboard shortcuts (including Cmd/Ctrl+C/X/V for `Doc`'s clipboard; inside an on-canvas field they stay the text clipboard), and `render()` including mm rulers.

Stepwise insertion (`placeStart`/`placeRecalc`): the first click goes through `placementPoint` (object snaps, else the insertion grid); every following measure reads the cursor through `snapPoint`, and when it lands on an object point the measure is taken exactly, without step rounding or the soft 90° angle snap, so the shape passes through that point.

Collaborators plug in through `OpApi` (fillet/chamfer/offset preview and apply) and `PlaceApi` (stepwise insertion from the create panel). Colours come from CSS variables in `index.html`.

**Depends on:** `core/doc`, `core/ops`, `core/create`, `core/faces`, `core/entry`, `core/dims`, `ui/entry`.
