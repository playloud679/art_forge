# core/file

**Source:** `src/core/file.ts` · **Tests:** `tests/file.test.ts`

Project file format: JSON with `format: 'art_forge'` (legacy `'artcraft'` accepted on open, see `LEGACY_FORMATS`), `version` (`FILE_VERSION = 1`), `savedAt`, `page`, `color`, `shapes`, `toolpaths`. Saved as `.afg`; the old `.acf`/`.acr` are also accepted on open.

- `serialize(p)` — stamps format, version and date.
- `parseProject(text)` — validates and cleans every field (drops shapes with < 2 valid points, rejects bad colours, fills param defaults), calls `reserveIds`. Throws on a file that is not an ArtForge project.

**Invariant:** old files must keep loading; bump `FILE_VERSION` and migrate in `parseProject` when the format changes. User files are user data (GOLDEN_STD §18).
