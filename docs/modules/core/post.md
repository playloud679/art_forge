# core/post

**Source:** `src/core/post.ts`, data `src/postp/*.con` (ArtCAM-format post-processors) · **Tests:** `tests/core.test.ts`, `tests/toolpaths.test.ts`

Turns toolpaths into machine code.

- `parseCon(text)` → `PostConfig`: `FORMAT=[name|#/@|prefix|int.dec|scale]` (`#` prints only when the value changes, `@` always), `START`/`END`/`TOOLCHANGE` lists, `*_MOVE` templates, units, EOL (`[13][10]` codes), line numbering. Unknown keys are ignored.
- `runPost(cfg, paths, job)` — fills `[VAR]` templates; INCH configs convert from mm. The first toolpath emits `START`; later ones emit `TOOLCHANGE` only when the tool number changes.

The `.con` files are bundled into the page by `ui/paths-panel` (`import.meta.glob`) so the app works from `file://`. They are hand-editable data, not generated.
