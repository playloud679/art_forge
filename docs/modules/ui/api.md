# ui/api

**Source:** `src/ui/api.ts`, `src/ui/posts.ts` · **Tests:** `tests/optimize.test.ts` (the core it calls); the API itself is checked in the browser

`mountApi(doc, { afterPage, fit })` sets `window.artforge`, a scripting API on the open document. Every mutation is wrapped in `checkpoint()`/`emit()`: one undo step, and the editor and panels redraw. Units: mm, degrees (counter-clockwise), Y up, Z 0 = top of the material. Bad input throws `Error('artforge: …')`.

| Group | Calls |
|---|---|
| Document | `version`, `page(p?)` (w, h, t, mat, xy, z0; material ids from `materials()`), `clear()`, `shapes()`, `select(ids)`, `remove(ids)`, `fit()`, `undo()`, `redo()`, `save()` → .afg text, `load(text)` |
| Drawing (→ new ids) | `rect({x,y,w,h,radius?,angle?})`, `circle({x,y,r})`, `ellipse({x,y,w,h,angle?})`, `polygon({x,y,r,n,angle?})`, `star({x,y,r,ri,n,angle?})`, `polyline(pts, closed?)` (`{x,y}` or `[x,y]`), `arc(start, end, onArc)`, `svg(text)`, `dxf(text)` |
| Editing (→ ids) | `move(ids, dx, dy)`, `rotate(ids, deg, c?)` (default centre of the vectors), `boolean(ids, union|subtract|intersect|xor)`, `offset(ids, dist, in|out|both, round|chamfer|sharp)` (adds new vectors) |
| Tools | `machine(m?)` (the machine profile: `rpmMin`, `rpmMax`, `feedMax`, `light`, `dwell`, `parkZ`; the same profile as the library and G-code panels, kept in this browser), `machine.reset()` (back to the defaults), `materials()`, `tools(shape?)` (library names, e.g. `Flat Ø6 2F`, `Drill Ø5 2F`, `V-bit 90° Ø12`), `cutData(tool, material?, stickout?)` (with the machine profile) |
| Toolpaths | `toolpath(opts)` → summary, `toolpaths()`, `moves(id)`, `removeToolpaths(ids?)`, `optimize()` |
| Output | `posts()` (post-processor names, bundled and imported), `addPost(name, text)` (import a .con text, kept in this browser; throws if it is not a post; → name), `removePost(name)` (imported only; false for a bundled one), `gcode(post?, ids?, {pause?, dwell?, parkZ?})` (`dwell`: seconds after M3, default the machine profile's, 3 s; `parkZ`: park height above the surface, default the profile's, 20 mm; default post `gcode_arc_mm`, `DEFAULT_POST`, default all toolpaths chained in list order; `pause`: manual tool change with M0 at every change of tool, see `core/post`) |

`toolpath(opts)`: `kind` (`profile-out|profile-in|profile-on|pocket|drill|vcarve`), `depth`, `tool` (library name or a full `Tool`), `shapes` (ids, default all), and optionally `name`, `material` (default the page's), `stickout`, `spindle`/`feed`/`plunge` and any `OpParams` field (`passDepth`, `stepover`, `safeZ` default 5, `multi`, `ramp` (default `rampFor`: 10 × pass for profiles and pockets; 0 = none), `tabs`, `tabWidth`, `tabHeight`, `overcut`, `dir`, `allowance`, `finishDir`, `springPass`, `vAngle` default the V bit's angle, `vStep`, `strategy`, `xyStep` default `cutData.xyStep` when `strategy` is `'xy'`). Missing cutting data comes from `core/tools.cutData` with the tool sticking out at least depth + 1 mm (as in the tool library); `passDepth` = min(pass, depth). An empty result throws instead of adding the toolpath. Summary: `{id, name, kind, tool, depth, passDepth, spindle, feed, plunge, moves, cut, rapid, minutes}`.

Optimisation: contour order inside each toolpath is done by `core/toolpath` (nearest first, holes before outlines); `optimize()` reorders the list with `core/toolpaths.sortOps`.

**`machine(m)` merges, it does not replace**: only the fields given change, the others keep their stored value. So passing back a profile read before `light: true` was set does not remove `light` (that profile has no `light` field). Turn a field off explicitly, or start again from the defaults:

```js
const saved = artforge.machine()                  // { rpmMin: 8000, rpmMax: 24000, feedMax: 6000 }
artforge.machine({ light: true, rpmMax: 12000 })
artforge.machine(saved)                           // rpmMax back to 24000, but light is still true
artforge.machine({ light: false })                // light off
artforge.machine.reset()                          // or: everything back to DEFAULT_MACHINE (spin-up 3 s, park 20 mm)
```

`posts.ts`: the post registry shared with `ui/paths-panel`. `DEFAULT_POST` (`gcode_g17_mm.con`, preselected in the panel and used by `gcode()` without a name); `postFile(name?)` — the file name asked for (with or without `.con`, any case; none = `DEFAULT_POST`), also by a bundled post's old name in `RENAMED` (`gcode_arc_mm` → `gcode_g17_mm`, unless an imported post has that name), used by `gcode()` and `removePost()`; `postTexts` — bundled `src/postp/*.con` plus imported posts by file name (an imported one wins over a bundled one of the same name; a live binding, rebuilt on change); `postNames()`, `isUserPost(name)`, `addPost(name, text)` → `{name, stored}` (`.con` added if missing, rejected unless `core/post.isPost`; `stored` false when localStorage is full or unavailable: kept for the session), `removePost(name)`, `postsChanged` (listeners). Imported posts persist in localStorage `artforge.posts` (`{fileName: text}`).

**Validation:** `npm run build`, then load `dist/index.html` (or the dev server) and call in the console, e.g. `artforge.rect({x:10,y:10,w:100,h:60}); artforge.toolpath({kind:'pocket', tool:'Flat Ø6 2F', depth:4}); artforge.gcode().length > 0`. Headless: append a `<script>` calling the API to a copy of `dist/index.html` and run Chrome with `--headless=new --dump-dom`.

**Depends on:** `core/doc`, `core/create`, `core/ops`, `core/dxf`, `core/svg`, `core/tools`, `core/toolpaths`, `core/post`, `core/sim`, `ui/paths-panel` (`simPaths`).
