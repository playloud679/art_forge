# core/file

**Source:** `src/core/file.ts` · **Tests:** `tests/file.test.ts`

Project file format: JSON with `format: 'art_forge'` (legacy `'artcraft'` accepted on open, see `LEGACY_FORMATS`), `version` (`FILE_VERSION = 1`), `savedAt`, `page` (`t` = material thickness, added in 0.6.0; missing or invalid → `DEFAULT_T` = 18 mm, so `FILE_VERSION` stays 1), `color`, `shapes`, `toolpaths`. Saved as `.afg`; the old `.acf`/`.acr` are also accepted on open.

- `serialize(p)` — stamps format, version and date.
- `parseProject(text)` — validates and cleans every field (drops shapes with < 2 valid points, rejects bad colours, fills param defaults; `ramp`/`tabs`/`tabWidth`/`tabHeight` are kept only when positive, so files from before 0.4.0 read as plunge and no tabs — an additive change, `FILE_VERSION` stays 1), calls `reserveIds`. Throws on a file that is not an ArtForge project.

**Invariant:** old files must keep loading; bump `FILE_VERSION` and migrate in `parseProject` when the format changes. User files are user data (GOLDEN_STD §18).
