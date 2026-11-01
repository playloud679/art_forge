# ui/shell

**Source:** `src/ui/main.ts`, `src/ui/icons.ts`, `index.html`

App entry point and layout.

- `index.html` — markup, all CSS (ArtCAM colour tokens on `:root`, bevelled `--raised`/`--pressed`/`--sunken`), panel structure.
- `main.ts` — creates `Doc` and `Editor`, wires toolbar, sidebar tabs (Progetto / Assistente / Percorsi), colour palette (ArtCAM `DEFAULT.PAL`), transform, align/distribute, boolean ops, join/close/reverse, arrays, page/snap/history, files; mounts the panels.
- `icons.ts` — inline 24×24 SVG icons (`icon(name, size)`), `currentColor`.

The ArtCAM look is deliberate project intent (see `AGENTS.md`).
