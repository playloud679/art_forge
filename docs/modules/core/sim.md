# core/sim

**Source:** `src/core/sim.ts` · **Tests:** `tests/sim.test.ts`

Machining time and tool position over time, used by the time estimate and the on-canvas simulation (`ui/paths-panel`, `ui/editor`).

- `RAPID_FEED` — rapid traverse rate assumed for estimates (5000 mm/min); real machines differ, so times are estimates.
- `SimPath {moves, diameter, feed, plunge, vTan?, ball?, drill?, flutes?, fluteLen?}` — the cutter shape for `core/stock`: `vTan` a V bit (tangent of its half angle; V-carve, or a V bit used in any toolpath), `ball` a ball nose. `drill`, `flutes` and `fluteLen` only shape the tool drawn by `ui/view3d`.
- `simulate(paths: SimPath[])` → `Sim`: cumulative minutes `ends[k][i]` at which the tool reaches each move, paths machined one after the other. Rapids run at `RAPID_FEED`, plunges (and straight-down feed moves) at the plunge rate (feed if 0), everything else at the feed; a zero rate adds no time. The travel from one path to the next counts in the second path.
- `toolAt(sim, time)` → `{ k, i, pos }`: path, the move being travelled to (0 = at its first point) and the interpolated position; time is clamped to the job, empty paths are skipped, null when there are no moves.

Invariants: `ends` is non-decreasing across all paths; `toolAt` at `total` is the last move.

**Depends on:** `core/types`.
