# core/post

**Source:** `src/core/post.ts`, data `src/postp/*.con` (ArtCAM-format post-processors written for ArtForge) · **Tests:** `tests/core.test.ts`, `tests/toolpaths.test.ts` (manual tool change)

Turns toolpaths into machine code.

- `parseCon(text)` → `PostConfig`: `FORMAT=[name|#/@|prefix|int.dec|scale]` (`#` prints only when the value changes, `@` always), `START`/`END`/`TOOLCHANGE` lists, `*_MOVE` templates, units, EOL (`[13][10]` codes), line numbering. Unknown keys are ignored. `isPost(cfg)` — true when it has a `RAPID_RATE_MOVE` or `FEED_RATE_MOVE` (used to reject imported files that are not posts).
- `runPost(cfg, paths, job)` — fills `[VAR]` templates; INCH configs convert from mm. All toolpaths are chained in one program. The first toolpath emits `START`; later ones change tool only when the tool number changes: with the post's `TOOLCHANGE` block, or by a **manual tool change** (since 0.14.0).
- **Manual tool change** — when `job.pause` is set, or the post has no `TOOLCHANGE` block (`gcode_mm`, `gcode_arc_mm`, `gcode_inch`, `grbl_mm`: before 0.14.0 the change was silently lost and the job went on with the wrong tool and speed). Only for G-code posts (`isGcode`: the rapid template is `G0`/`G00`); others (HPGL…) never pause. Block: rapid to safe Z (Z always written, a repeated line skipped), `M5`, `(TOOL CHANGE: FIT T2 … - ZERO Z - RESUME)`, `M0`, `S<rpm>M3`, `G4P3` (spin-up). After `START` the program names the first tool `(TOOL T1 …)`. Comments and `[TOOLDESC]` are plain ASCII (`Ø` → `D`, `°` → `DEG`, no brackets). Lines get `[N]` numbers when the post numbers its moves.
- `toolChanges(cfg, paths, pause)` → `{changes, pauses}` — for the panel's message.

Bundled posts (since 0.16.0 all written for ArtForge, MIT; the Delcam/ArtCAM files shipped before were removed): `gcode_mm`, `gcode_arc_mm` (default: + G17), `gcode_inch`, `grbl_mm` (LF, M2, spin-up dwell), `mach3_mm` (numbered lines, `T…M6` tool change block; Mach3/Mach4/LinuxCNC), `hpgl` (plotters, 40 units/mm, pen up/down). Every G-code post has a `PLUNGE_RATE_MOVE`, so plunges run at the plunge rate. Machine-specific posts (e.g. from an ArtCAM install) are imported by the user, see `ui/api` (`ui/posts`).

The `.con` files are bundled into the page by `ui/posts` (`import.meta.glob`) so the app works from `file://`. They are hand-editable data, not generated; write new ones from scratch, never copy vendor files.

**Validation:** `npx vitest run tests/core.test.ts tests/toolpaths.test.ts` — every bundled post gives non-empty output, plunge rate, ASCII tool comment, `isPost`, tool change with and without `TOOLCHANGE`.
