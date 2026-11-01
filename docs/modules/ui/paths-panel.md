# ui/paths-panel

**Source:** `src/ui/paths-panel.ts` · **Tests:** none (browser check)

`mountPathsPanel(doc, ed)` — the Percorsi panel: operation buttons, tool and depth fields, multi-figure mode and area picking, the toolpath list (order, visibility, edit, delete), cut length/time stats, and export through a chosen post-processor. All `src/postp/*.con` files are bundled with `import.meta.glob(..., '?raw')`.

**Depends on:** `core/toolpaths`, `core/post`, `core/faces`, `ui/editor`, `ui/icons`.
