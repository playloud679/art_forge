# core/faces

**Source:** `src/core/faces.ts` · **Tests:** `tests/faces.test.ts`

Splits overlapping closed figures into the separate areas ("faces") a user can pick for machining.

- `computeFaces(polys)` → `Face {paths (outer first, then holes), cover (indices of figures containing it)}`.
- `defaultAreas(faces)` — faces covered an odd number of times (even-odd rule).
- `inFace(p, face)` — point-in-area test.

Face order is the index used by `OpParams.areas`; changing it breaks saved projects. **Depends on:** `clipper-lib`, `core/toolpath`.
