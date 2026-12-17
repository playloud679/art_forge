# ui/text-panel

**Source:** `src/ui/text-panel.ts` · **Tests:** none (browser check; layout and fonts in `tests/font.test.ts`)

`mountTextPanel(doc)` — the *Text* section of the Assistant tab: text (several lines), font, capital height, extra letter spacing, line alignment, «Insert text».

- Fonts: *Sans (built-in)* is in the list from the start and selected, so text works in every browser without a file (Firefox and Safari have no Local Font Access). «System» lists the computer's installed fonts with the Local Font Access API (`queryLocalFonts`, Chrome/Edge, asks permission; one entry per family, its regular style; button hidden where the API is missing); «Open…» loads a `.ttf`/`.ttc` file. System fonts are added to the list, the selection stays as it is. Fonts are parsed on first use and cached for the session.
- Built-in font: `src/assets/fonts/sans.ttf` (17 kB), imported with `?inline` as a `data:` URL and decoded with `atob` (no `fetch`, works from `file://`). It is a Latin subset of Liberation Sans 2.1.5 (SIL OFL 1.1, licence in `src/assets/fonts/OFL.txt`), renamed «art_forge Sans» because the OFL reserves the name «Liberation» for unmodified fonts. Generated, do not edit by hand; to rebuild it, from the `LiberationSans-Regular.ttf` of the release `liberation-fonts-ttf-2.1.5`:
  `pyftsubset LiberationSans-Regular.ttf --unicodes="U+0020-007E,U+00A0-00FF,U+0152-0153,U+2013-2014,U+2018-201E,U+2022,U+2026,U+20AC" --no-hinting --drop-tables+=GPOS,GSUB,GDEF,kern,DSIG,FFTM --name-IDs='*' --output-file=sans.ttf`, then with fontTools set name IDs 1 and 16 to `art_forge Sans`, 4 to `art_forge Sans Regular`, 6 to `ArtForgeSans-Regular`, 3 to `art_forge Sans Regular; subset of Liberation Sans 2.1.5`. Test: `tests/font.test.ts` (characters present, capital height).
- The text becomes closed vectors (`core/font.textShapes`), centred on the page, added and selected as one undo step. The project stores the vectors, not the font.

**Depends on:** `src/assets/fonts/sans.ttf`, `core/font`, `core/ops`, `core/doc`.
