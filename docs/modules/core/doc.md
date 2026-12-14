# core/doc

**Source:** `src/core/doc.ts` · **Tests:** `tests/file.test.ts`, `tests/ops.test.ts`, `tests/toolpaths.test.ts`, `tests/api.test.ts` (`change`)

`Doc` — the single document state: `shapes`, `selection` (click order; the last one is the alignment reference), `color`, `toolpaths`, `tpSel`, `page`.

- Undo/redo by snapshots: call `checkpoint()` **before** a mutation, then `emit()` to notify `onChange` listeners. `change(f)` (since 0.25.3) does both halves of the bargain at once, all or nothing: it takes the checkpoint, runs `f`, and if `f` throws puts back the vectors, toolpaths, selections, page, colour and the undo/redo stacks before passing the error on (used by `ui/api`).
- `dirty` / `markSaved()` compare a content key (selection excluded).
- `toFileText`, `loadFileText`, `load`, `reset(page?)` — loading clears history; `reset` starts an empty document on the given page.
- Shapes: `selected`, `replaceSelected` (by id), `add` (applies current colour), `remove`, `duplicate`.
- Clipboard: `copy`, `cut`, `paste`, `canPaste`. Internal and in memory only (not in undo snapshots or the file); copies are deep, so editing the originals does not change them. After a copy each paste is offset one more step of (5, −5) mm; after a cut the first paste goes back in place. Callers wrap `cut`/`paste` in `checkpoint()`/`emit()`.
- Valid geometry only (since 0.25.1): `add`, `replaceSelected`, `addToolpath`, `replaceToolpath` and `load` throw (`ops.assertFinite`) before changing anything when a point is NaN or infinite, so invalid geometry cannot enter from the UI, the scripting API or a project (`core/file` already drops such points when reading).
- Toolpaths: `selectedPaths`, `addToolpath`, `replaceToolpath`, `removeToolpaths`, `moveToolpath` (list order = machining order).

**Depends on:** `core/ops`, `core/file`.
