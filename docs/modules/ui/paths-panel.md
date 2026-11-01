# ui/paths-panel

**Source:** `src/ui/paths-panel.ts` · **Tests:** none (browser check)

`mountPathsPanel(doc, ed)` — the Percorsi panel: operation buttons, tool and depth fields, tool in a 2×2 grid, depth / pass / safe Z on one row, and a *Rampa e ponticelli* sub-section (closed unless the edited toolpath uses them; hidden for drilling, only the ramp for pockets; tab width and height shown once there is at least one tab, validated against the depth), multi-figure mode and area picking, the toolpath list (order, visibility, edit, delete), cut length and estimated time (`core/sim`: feed, plunge and rapid rates; for one selected toolpath, the selection, or the whole job), a *Simulazione* section (play/pause, scrub bar, speed 10–1000×, stop; simulates the selected toolpaths or all visible ones in list order, rebuilt when they change, shown through `Editor.sim`), and export through a chosen post-processor. All `src/postp/*.con` files are bundled with `import.meta.glob(..., '?raw')`.

**Depends on:** `core/toolpaths`, `core/sim`, `core/post`, `core/faces`, `ui/editor`, `ui/icons`.
