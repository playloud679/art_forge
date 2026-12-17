# ui/text-panel

**Source:** `src/ui/text-panel.ts` · **Tests:** none (browser check; layout and fonts in `tests/font.test.ts`)

`mountTextPanel(doc)` — the *Text* section of the Assistant tab: text (several lines), font, capital height, extra letter spacing, line alignment, «Insert text».

- Fonts: «System» lists the computer's installed fonts with the Local Font Access API (`queryLocalFonts`, Chrome/Edge, asks permission; one entry per family, its regular style; button hidden where the API is missing); «Open…» loads a `.ttf`/`.ttc` file. Fonts are parsed on first use and cached for the session; with no font chosen, «Insert» tries the system list first (Arial when present); where «System» is hidden its message names only «Open…».
- The text becomes closed vectors (`core/font.textShapes`), centred on the page, added and selected as one undo step. The project stores the vectors, not the font.

**Depends on:** `core/font`, `core/ops`, `core/doc`.
