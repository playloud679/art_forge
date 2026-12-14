# ui/project

**Source:** `src/ui/project.ts` · **Tests:** none (browser check)

`mountProject(doc, ed, hooks)` — New / Open / Save / Save as; a `.dxf` or `.svg` dropped on the window goes to `hooks.importDrawing(name, text)`. Uses the File System Access API (Chrome/Edge) so Save overwrites the same file; elsewhere falls back to download and `<input type=file>`. Warns before discarding unsaved work (`doc.dirty`). New opens `#newdlg`: material W / H / thickness, the job origin X/Y picked on a proportional sketch of the sheet (four corners or centre, = Project → Zero XY) and Zero Z, prefilled from the current page (material kept); Cancel or Esc leaves the document as it is, OK calls `doc.reset(page)`.

**Depends on:** `core/doc`, `core/file`.
