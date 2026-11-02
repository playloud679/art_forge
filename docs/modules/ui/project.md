# ui/project

**Source:** `src/ui/project.ts` · **Tests:** none (browser check)

`mountProject(doc, ed, hooks)` — New / Open / Save / Save as; a `.dxf` or `.svg` dropped on the window goes to `hooks.importDrawing(name, text)`. Uses the File System Access API (Chrome/Edge) so Save overwrites the same file; elsewhere falls back to download and `<input type=file>`. Warns before discarding unsaved work (`doc.dirty`).

**Depends on:** `core/doc`, `core/file`.
