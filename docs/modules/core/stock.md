# core/stock

**Source:** `src/core/stock.ts` · **Tests:** `tests/stock.test.ts`, `tests/vcarve.test.ts`

The material block as a height map, carved by a flat (cylindrical) end mill; feeds the 3D view (`ui/view3d`).

- `Stock {w, h, t, cell, nx, ny, z}` — heights on (nx+2)×(ny+2) vertices: the cell centres plus a ring all round fixed at −t that draws the block sides. 0 = top of the material, −t = bottom. Cell (cx, cy) is at index `(cy+1)·(nx+2) + cx+1`.
- `makeStock(w, h, t, maxCells = 1 000 000, minCell = 0.05, maxSide = 4096)` — cell size from the budget (e.g. 200×150 mm → ≈0.17 mm, 110×80 mm → ≈0.09 mm), and never more than `maxSide` vertices a side, since `ui/view3d` keeps the heights in a texture. `resetStock` gives back the uncut block.
- `carve(st, a, b, r, vTan = 0)` — sweeps the tool along a straight move with Z linear, never below −t; moves entirely at or above Z 0 cut nothing. Flat end mill: each cell centre within r of the move goes down to the lowest Z of the part of the move within r of it (solved as a quadratic in the move parameter). V bit (`vTan` = tangent of the half angle): the cone surface over the cell, tip Z + ρ / vTan, with ρ the distance at the nearest point of the move (exact for level moves and plunges). Ball nose (`ball`): the sphere surface, tip Z + r − √(r² − ρ²), the same way.
- `Carver(st, sim).to(time)` (uses each path's `vTan`) — carves along a `core/sim` timeline incrementally as time moves forward; going back resets the block and starts over. The move under way is carved up to the tool. Returns the tool position (`toolAt`).

Invariants: carving only lowers heights; carving the whole job at once or in steps gives the same block (tested).
Limits: flat end mills, V bits and ball noses; the block is the page (toolpaths outside it are not shown).

**Depends on:** `core/sim`, `core/types`.
