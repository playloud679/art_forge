# core/post

**Source:** `src/core/post.ts`, data `src/postp/*.con` (ArtCAM-format post-processors) · **Tests:** `tests/core.test.ts`, `tests/toolpaths.test.ts` (manual tool change)

Turns toolpaths into machine code.

- `parseCon(text)` → `PostConfig`: `FORMAT=[name|#/@|prefix|int.dec|scale]` (`#` prints only when the value changes, `@` always), `START`/`END`/`TOOLCHANGE` lists, `*_MOVE` templates, units, EOL (`[13][10]` codes), line numbering. Unknown keys are ignored.
- `runPost(cfg, paths, job)` — fills `[VAR]` templates; INCH configs convert from mm. All toolpaths are chained in one program. The first toolpath emits `START`; later ones change tool only when the tool number changes: with the post's `TOOLCHANGE` block, or by a **manual tool change** (since 0.14.0).
- **Manual tool change** — when `job.pause` is set, or the post has no `TOOLCHANGE` block (135 of the 247 bundled posts, `gcode_mm` included: before 0.14.0 the change was silently lost and the job went on with the wrong tool and speed). Only for G-code posts (`isGcode`: the rapid template is `G0`/`G00`); others (HPGL…) never pause. Block: rapid to safe Z (Z always written, a repeated line skipped), `M5`, `(CAMBIO UTENSILE: MONTA T2 … - AZZERA Z - RIPRENDI)`, `M0`, `S<rpm>M3`, `G4P3` (spin-up). After `START` the program names the first tool `(UTENSILE T1 …)`. Comments are plain ASCII (`Ø` → `D`, `°` → `DEG`, no brackets). Lines get `[N]` numbers when the post numbers its moves.
- `toolChanges(cfg, paths, pause)` → `{changes, pauses}` — for the panel's message.

The `.con` files are bundled into the page by `ui/paths-panel` (`import.meta.glob`) so the app works from `file://`. They are hand-editable data, not generated.
