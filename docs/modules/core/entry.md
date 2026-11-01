# core/entry

**Source:** `src/core/entry.ts` · **Tests:** `tests/entry.test.ts`

Pure math behind on-canvas data entry (the DOM side is `ui/entry`).

- `roundStep(v, step)` — snap to a step; `step <= 0` leaves `v` unchanged.
- `polarTarget(base, mouse, opts)` — next point from length/angle, with soft snap to 0/90/180/270° within `tolDeg` and optional locked length/angle.
- `boxTarget`, `centerBox` — rectangle corner from mouse or typed width/height, optional square.

**Invariant:** results never contain `-0` (`clean`).
