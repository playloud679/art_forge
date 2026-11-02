# core/font

**Source:** `src/core/font.ts` · **Tests:** `tests/font.test.ts` (layout with a fake font always; the parser on macOS Arial / a `.ttc` when present)

Minimal TrueType reader and text layout into closed vectors, no dependencies.

- `parseFont(buffer)` → `Font`: `.ttf`, or the first font of a `.ttc` collection. Tables `head`, `hhea`, `maxp`, `hmtx`, `loca`, `glyf`, `cmap` (format 12 for full Unicode, else format 4). Simple and composite glyphs (x/y offsets, scale, 2×2 matrix; point-matched placement is not supported). Throws a user message for non-fonts, CFF outlines (`OTTO`, most `.otf`), missing tables or no Unicode map.
- `flattenContour(points, chord)` — quadratic TrueType contour → polyline: implied on-curve midpoints, curves cut into chords about `chord` font units long.
- `textShapes(font, text, {height, spacing, lineSpacing, align})` → closed `Shape`s in mm: `height` = capital height (measured on «H», else 0.7 em); first baseline at y = 0, lines go down (font line height × `lineSpacing`); `align` per line. Outer contours counter-clockwise, holes clockwise, decided by nesting (whatever the font's convention), so toolpaths treat letters and their holes correctly. Missing characters are skipped. No kerning, no hinting.

**Depends on:** `core/ops` (`mk`), `core/types`.
