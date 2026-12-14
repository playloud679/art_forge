# ui/api

> **For testing and automation, not for end users.** `window.artforge` exists for automated tests (Playwright), scripted automation and AI agents. While art_forge is in alpha it may change without notice, including in incompatible ways.

**Source:** `src/ui/api.ts`, `src/ui/args.ts`, `src/ui/posts.ts` · **Tests:** `tests/api.test.ts` (the API mounted on a `Doc` in Node: argument checks, unchanged document after an error, the examples of this page and of the README), `tests/optimize.test.ts` (the core it calls)

`mountApi(doc, { afterPage, fit })` sets `window.artforge`, a scripting API on the open document. Every mutation runs in `Doc.change` and then `emit()`: one undo step, all or nothing, and the editor and panels redraw. Units: mm, degrees (counter-clockwise), Y up, Z 0 = top of the material. Every argument is checked before anything changes (since 0.25.0, see *Errors*); bad input throws `Error('artforge: …')`.

`ids` below is one vector id or an array of ids; every id must exist. Calls that draw or edit return the ids of the new vectors.

**Vector ids are never implied** (since 0.26.0): no call that takes vector ids falls back to the selection or to every vector. `ids` (and `shapes` in `toolpath`) is required; passed but `undefined`, `null` or `[]` it throws `"ids" was passed but is undefined: give the ids of the vectors to use…`, so an id variable left `undefined` by an earlier error cannot make a call act on the whole drawing. Only `select([])` takes an empty array: it clears the selection. To work on everything, say so: `artforge.shapes().map(s => s.id)`.

### Document

| Call | Arguments (**bold** = required) | Default |
|---|---|---|
| `version` | the app version (a string) | |
| `page(p?)` → page | `w`, `h`, `t` (> 0); `mat` (an id of `materials()`); `xy` (`bl` `br` `tl` `tr` `c`: the machine zero); `z0` (`top` `bottom`) | without `p`: read only; the fields not given stay |
| `clear()` | | |
| `shapes()` → vectors | | |
| `select(ids)` | **ids**; `[]` clears the selection | |
| `remove(ids)` | **ids** | |
| `fit()`, `undo()`, `redo()` | | |
| `save()` → .afg text, `load(text)` | **text** (a project file) | |

### Drawing

| Call | Options (**bold** = required) | Default |
|---|---|---|
| `rect(o)` | **x**, **y** (bottom-left corner), **w**, **h** (> 0), `radius` (>= 0), `angle` | radius 0, angle 0 (about the corner) |
| `circle(o)` | **x**, **y** (centre), **r** (> 0) | |
| `ellipse(o)` | **x**, **y** (centre), **w**, **h** (> 0), `angle` | angle 0 |
| `polygon(o)` | **x**, **y**, **r** (> 0, to the corners), **n** (whole, >= 3), `angle` | angle 0 |
| `star(o)` | **x**, **y**, **r**, **ri** (outer and inner radius, > 0), **n** (points, whole, >= 2), `angle` | angle 0 |
| `polyline(pts, closed?)` | **pts**: at least 2 points, `{x, y}` or `[x, y]`; `closed` (boolean) | open |
| `arc(start, end, onArc)` | **start**, **end**, **onArc**: points `{x, y}` (not aligned) | |
| `svg(text)`, `dxf(text)` | **text** | |

### Editing

| Call | Arguments | Default |
|---|---|---|
| `move(ids, dx, dy)` | **ids**, **dx**, **dy** | |
| `rotate(ids, deg, c?)` | **ids**, **deg** (counter-clockwise), `c` (a point) | c = centre of the vectors |
| `boolean(ids, op)` | **ids**, **op** (`union` `subtract` `intersect` `xor`) | |
| `offset(ids, dist, dir?, corner?)` | **ids**, **dist** (> 0), `dir` (`in` `out` `both`), `corner` (`round` `chamfer` `sharp`); adds new vectors, the originals stay | `out`, `round` |

### Tools

| Call | Arguments | Default |
|---|---|---|
| `materials()` → `{id, name}[]`, `tools(shape?)` → names | `shape` (`flat` `ball` `vbit` `drill`) | all |
| `cutData(tool, material?, stickout?)` | **tool** (a library name, any case, e.g. `Flat Ø6 2F`, `Drill Ø5 2F`, `V-bit 90° Ø12`; or a full tool object, see below), `material` (an id), `stickout` (> 0) | the page's material, `defaultStickout`; uses the machine profile |
| `machine(m?)` → profile | `rpmMin` (>= 0, not above `rpmMax`), `rpmMax`, `feedMax` (> 0), `light` (boolean), `dwell` (seconds, >= 0), `parkZ` (>= 0); the same profile as the library and G-code panels, kept in this browser | without `m`: read only; merges (see below) |
| `machine.reset()` → profile | back to the defaults | 8000–24,000 rpm, 6000 mm/min, rigid, dwell 3 s, park 20 mm |

A tool object: **name**, **diameter** (> 0), and optionally `spindle`, `feed`, `plunge` (> 0), `number`, `flutes` (whole, >= 1), `shape` (`flat` `ball` `vbit` `drill`), `angle`, `fluteLen` (> 0).

### Toolpaths

| Call | Arguments | Default |
|---|---|---|
| `toolpath(opts)` → summary | see below | |
| `toolpaths()` → summaries, `optimize()` → summaries | | |
| `moves(id)` → moves | **id** (a toolpath id) | |
| `removeToolpaths(ids?)` | toolpath ids; passed but `undefined`, `null` or `[]` throws | called with no argument: every toolpath |

`toolpath(opts)`:

| Option | Value | Default |
|---|---|---|
| **kind** | `profile-out` `profile-in` `profile-on` `pocket` `drill` `vcarve` | |
| **depth** | > 0 (mm below the surface) | |
| **shapes** | vector ids (one id or a non-empty array); missing, `undefined`, `null` or `[]` throws, whatever is selected | |
| **tool** | a library name or a tool object (as in `cutData`) | |
| `name` | text | `defaultName` (kind and tool) |
| `material` | a material id | the page's |
| `stickout` | > 0 | `defaultStickout`, at least depth + 1 |
| `spindle`, `feed`, `plunge` | > 0 | `cutData` |
| `passDepth`, `stepover` (fraction of Ø), `safeZ` | > 0 | min(`cutData` pass, depth), `cutData` (0.4), 5 |
| `multi` | `auto` `separate` `intersect` `union` `evenodd` `areas` | `auto` |
| `ramp` | >= 0 (mm; 0 = straight plunge) | `rampFor`: 10 × pass for profiles and pockets |
| `tabs` (whole), `tabWidth`, `tabHeight`, `overcut`, `allowance` | >= 0 | none |
| `dir`, `finishDir` | `climb` `conv` | climb, the roughing direction |
| `springPass` | boolean | false |
| `vAngle` | > 0 and < 180 | the V bit's angle (60) |
| `vStep`, `xyStep` | > 0 | 0.1; `cutData.xyStep` when `strategy` is `xy` |
| `strategy` | `z` `xy` | `z` |

Missing cutting data comes from `core/tools.cutData` with the tool sticking out at least depth + 1 mm (as in the tool library). An empty result throws instead of adding the toolpath, with the reason from `core/toolpaths.emptyReason`: which vector is open, the tool's diameter against the vector's smallest side, or which vector is not valid geometry. Summary: `{id, name, kind, tool, depth, passDepth, spindle, feed, plunge, moves, cut, rapid, minutes}`.

### Output

| Call | Arguments | Default |
|---|---|---|
| `posts()` → names | | |
| `addPost(name, text)` → name | **name** (not empty), **text** (a .con post-processor; kept in this browser) | |
| `removePost(name)` → boolean | **name** (imported posts only; false for a bundled one) | |
| `gcode(post?, ids?, opts?)` → text | `post` (a name of `posts()`, with or without `.con`, any case; the old `gcode_arc_mm` still works), `ids` (toolpath ids; `null` or `[]` throws), `opts`: `pause` (boolean: M0 at every change of tool, see `core/post`), `dwell` (seconds after M3, >= 0), `parkZ` (>= 0, above the surface) | `gcode_g17_mm` (`DEFAULT_POST`); `ids` absent or `undefined` (to reach `opts`: `gcode(undefined, undefined, { pause: true })`) = every toolpath chained in list order (G-code only reads the document); no pause, dwell and park from the machine profile (3 s, 20 mm) |

### Errors

`ui/args` checks every argument against a small table per call (`API_OPTIONS` in `api.ts`) before the document changes. An error names the call, the option and the value received:

- an options object given to a call that takes its arguments directly (`API_DIRECT`: `polyline`, `arc`, `move`, `rotate`, `boolean`, `offset`, `select`, `remove`, `svg`, `dxf`, `load`, `tools`, `moves`, `removeToolpaths`, `addPost`, `removePost`, `gcode`): `polyline() takes an array of points, e.g. polyline([[0,0],[10,0]]), not an options object`;
- an option the call does not take: the message lists the valid ones and suggests the nearest when the slip is obvious (one or two letters off, or one name the start of the other);
- a required option missing: named;
- numbers must be finite (no `NaN`, no `Infinity`), and > 0 or >= 0 where the table says so (radii, widths, depths, diameters);
- names from a list (`kind`, material, post-processor, tool, `op`, `dir`, …): the message lists the valid values;
- vector and toolpath ids: each must exist; the message says which one does not and lists the ones that do. An id reference passed but empty (`undefined`, `null`, `[]`) throws instead of meaning "all".

A call that fails leaves the document as it was: no vector, no toolpath, no change of selection or page, no undo step. Arguments are checked first; what can only fail inside the core (a move that overflows to Infinity, refused by `core/ops.assertFinite`) is rolled back by `Doc.change`.

```js
artforge.circle({ cx: 50, cy: 50, r: 15 })  // throws: artforge: unknown option "cx" for circle(); valid: x, y, r. Did you mean "x"?
artforge.polyline({ pts: [[0, 0], [10, 0]] })  // throws: artforge: polyline() takes an array of points, e.g. polyline([[0,0],[10,0]]), not an options object.
artforge.circle({ x: 50, y: 50 })  // throws: artforge: missing required option "r" for circle().
artforge.rect({ x: 0, y: 0, w: NaN, h: 10 })  // throws: artforge: rect(): "w" must be a number > 0, got NaN.
artforge.toolpath({ kind: 'pocket', tool: 'Flat Ø6 2F', depth: 8 })  // throws: artforge: missing required option "shapes" for toolpath().
artforge.toolpath({ kind: 'pocket', shapes: undefined, tool: 'Flat Ø6 2F', depth: 8 })  // throws: artforge: toolpath(): "shapes" was passed but is undefined: give the ids of the vectors to use
artforge.toolpath({ kind: 'pockt', shapes: 1, tool: 'Flat Ø6 2F', depth: 8 })  // throws: artforge: toolpath(): "kind" must be one of profile-out, profile-in, profile-on, pocket, drill, vcarve, got "pockt". Did you mean "pocket"?
artforge.toolpath({ kind: 'pocket', shapes: [999], tool: 'Flat Ø6 2F', depth: 8 })  // throws: artforge: toolpath(): no vector with id 999
artforge.gcode('gcode_mn')  // throws: artforge: gcode(): unknown post-processor "gcode_mn"; valid: gcode_g17_mm, gcode_inch, gcode_mm, grbl_mm, hpgl, mach3_mm. Did you mean "gcode_mm"?
```

Breaking since 0.26.0: `toolpath()` without `shapes` (it used every vector) and the vector-id calls with `ids` undefined (`move`, `rotate`, `offset`, `boolean` acted on every vector) now throw; `removeToolpaths()` with an argument that is `undefined`, and `gcode()` / `removeToolpaths()` with `null` or `[]`, throw too.

Breaking since 0.25.0: calls that used to pass are refused when they carry an unknown option (it used to be ignored, or for `toolpath` passed on unchecked), a negative or zero width or radius (`rect` with a negative `w` used to draw leftwards), a `polygon` with fewer than 3 sides, a missing id (`gcode` and `removeToolpaths` used to skip it), or an unknown `tools()` shape.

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

**Validation:** `npm run build`, then load `dist/index.html` (or the dev server) and call in the console, e.g. `const r = artforge.rect({x:10,y:10,w:100,h:60}); artforge.toolpath({kind:'pocket', shapes: r, tool:'Flat Ø6 2F', depth:4}); artforge.gcode().length > 0`. Headless: append a `<script>` calling the API to a copy of `dist/index.html` and run Chrome with `--headless=new --dump-dom`.

**Depends on:** `ui/args` (the checks), `core/file` (`KINDS`, `MULTI`), `core/doc`, `core/create`, `core/ops`, `core/dxf`, `core/svg`, `core/tools`, `core/toolpaths`, `core/post`, `core/sim`, `ui/paths-panel` (`simPaths`).
