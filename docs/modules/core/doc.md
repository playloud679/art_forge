# core/doc

**Source:** `src/core/doc.ts` · **Tests:** `tests/file.test.ts`, `tests/ops.test.ts`, `tests/toolpaths.test.ts`

`Doc` — the single document state: `shapes`, `selection` (click order, first = key object), `color`, `toolpaths`, `tpSel`, `page`.

- Undo/redo by snapshots: call `checkpoint()` **before** a mutation, then `emit()` to notify `onChange` listeners.
- `dirty` / `markSaved()` compare a content key (selection excluded).
- `toFileText`, `loadFileText`, `load`, `reset` — loading clears history.
- Shapes: `selected`, `replaceSelected` (by id), `add` (applies current colour), `remove`, `duplicate`.
- Toolpaths: `selectedPaths`, `addToolpath`, `replaceToolpath`, `removeToolpaths`, `moveToolpath` (list order = machining order).

**Depends on:** `core/ops`, `core/file`.
