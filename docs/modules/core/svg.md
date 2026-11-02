# core/svg

**Source:** `src/core/svg.ts` · **Tests:** `tests/svg.test.ts`

SVG import without a DOM (works in tests and in the page).

- `parseSvg(text)` → `Shape[]` in mm, Y up. Tags are read with a small tokenizer (comments and CDATA removed). Drawn: `path`, `rect` (with `rx`/`ry`), `circle`, `ellipse`, `line`, `polyline`, `polygon` — all converted to path data and read by one parser. Nested `transform`s compose. Content of `defs`, `clipPath`, `mask`, `symbol`, `marker`, `pattern`, `text`, gradients, filters, `style`, `script` is skipped, as are elements with `display:none` (attribute or style). Not supported: `<use>`, text, images, CSS classes.
- Units: the root `width`/`height` (mm, cm, in, pt, pc, px; plain = px at 96 dpi) with `viewBox` give the scale to mm (uniform: the smaller axis scale). Y is flipped so the SVG page's bottom edge is y = 0; without a page size the drawing's bottom-left corner goes to the origin.
- `parsePathData(d, chord)` — every command, absolute and relative, implicit repeats, smooth curves (S/T reflect the previous control point), elliptical arcs (endpoint → centre, radii scaled up when too small; flags without separators). Curves are cut into chords about `chord` user units long (0.25 mm after the transform). Each subpath is a polyline, closed when it ends with Z.
- `parseTransform(s)` — matrix, translate, scale, rotate (with centre), skewX, skewY, composed left to right.
- A damaged path is skipped; the rest still imports. Throws a user message when the text is not SVG or has nothing to import.

**Depends on:** `core/ops` (`mk`), `core/types`.
