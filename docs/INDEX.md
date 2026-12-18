# Documentation index

Source-to-doc map (GOLDEN_STD §0). Read the module doc before the source.

## Core (`src/core/`, pure TypeScript, unit-tested)

| Module | Source | Doc | Tests |
|---|---|---|---|
| types | `types.ts`, `clipper.d.ts` | [core/types](modules/core/types.md) | — |
| ops | `ops.ts` | [core/ops](modules/core/ops.md) | `core`, `ops` |
| create | `create.ts` | [core/create](modules/core/create.md) | `create` |
| dims | `dims.ts` | [core/dims](modules/core/dims.md) | `dims` |
| entry | `entry.ts` | [core/entry](modules/core/entry.md) | `entry` |
| faces | `faces.ts` | [core/faces](modules/core/faces.md) | `faces` |
| toolpath | `toolpath.ts`, `toolpaths.ts` | [core/toolpath](modules/core/toolpath.md) | `core`, `faces`, `toolpaths`, `tabs`, `cutting`, `vcarve`, `optimize` |
| sim | `sim.ts` | [core/sim](modules/core/sim.md) | `sim` |
| stock | `stock.ts` | [core/stock](modules/core/stock.md) | `stock`, `vcarve` |
| post | `post.ts`, `../postp/*.con` (own posts) | [core/post](modules/core/post.md) | `core`, `toolpaths`, `gcode` |
| file | `file.ts` | [core/file](modules/core/file.md) | `file` |
| doc | `doc.ts` | [core/doc](modules/core/doc.md) | `file`, `ops`, `toolpaths` |
| dxf | `dxf.ts` | [core/dxf](modules/core/dxf.md) | — |
| tools | `tools.ts` | [core/tools](modules/core/tools.md) | `tools` |
| svg | `svg.ts` | [core/svg](modules/core/svg.md) | `svg` |
| font | `font.ts` | [core/font](modules/core/font.md) | `font` |

## UI (`src/ui/`, DOM, checked in the browser)

| Module | Source | Doc |
|---|---|---|
| shell | `main.ts`, `icons.ts`, `/index.html` | [ui/shell](modules/ui/shell.md) |
| editor | `editor.ts` | [ui/editor](modules/ui/editor.md) |
| entry | `entry.ts` | [ui/entry](modules/ui/entry.md) |
| create-panel | `create-panel.ts` | [ui/create-panel](modules/ui/create-panel.md) |
| paths-panel | `paths-panel.ts` | [ui/paths-panel](modules/ui/paths-panel.md) |
| series-panel | `series-panel.ts` | [ui/series-panel](modules/ui/series-panel.md) |
| units | `units.ts` | [ui/units](modules/ui/units.md) |
| tool-library | `tool-library.ts` | [ui/tool-library](modules/ui/tool-library.md) |
| text-panel | `text-panel.ts`, `/src/assets/fonts/sans.ttf` (+ `OFL.txt`), `/src/assets/fonts/google.json`, `/scripts/google-fonts.mjs` | [ui/text-panel](modules/ui/text-panel.md) |
| view3d | `view3d.ts` | [ui/view3d](modules/ui/view3d.md) |
| project | `project.ts` | [ui/project](modules/ui/project.md) |
| api | `api.ts`, `args.ts`, `posts.ts` | [ui/api](modules/ui/api.md) |

Tests are `tests/<name>.test.ts`; run all with `npm test`.
