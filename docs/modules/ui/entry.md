# ui/entry

**Source:** `src/ui/entry.ts` · **Tests:** none (browser check)

`DataEntry` — floating number inputs that follow the geometry being drawn. Values track the mouse until the user types one; that field is then locked (`locks`) while the others stay free. Tab cycles fields, Enter accepts, Escape cancels. Math lives in `core/entry`.
