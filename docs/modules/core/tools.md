# core/tools

**Source:** `src/core/tools.ts` · **Tests:** `tests/tools.test.ts`

Built-in tool library and cutting data computed from the material.

- `MATERIALS` — 13 materials (softwood, hardwood, MDF, plywood, acrylic, polycarbonate, PVC foam, HDPE/POM, aluminium composite, FR4/PCB, aluminium, brass, foam), each with cutting speed `vc` (m/min), chip load `fz6` (mm/tooth for a Ø6 tool), depth per pass `ap` (× D), plunge fraction and specific cutting force `kc` (N/mm²). `materialById` falls back to the first. Typical carbide router values: starting points, not guarantees.
- `LIBRARY` — tools by shape (`ToolShape`: flat, ball, vbit, drill; `SHAPE_LABEL`): flat Ø1–12 (2 or 3 flutes) plus single-flute Ø3–8, ball Ø1–12, V bits 20°–120° Ø3.175–25, drills Ø1–10. Names are unique.
- `fluteLength(tool)` — the tool's `fluteLen`, else flat/ball 3 × Ø within 4–30 mm, drill 6 × Ø within 6–40 mm, V bit the height of its cone. Library tools carry it as `fluteLen`.
- `cutData(tool, material, machine)` → `{spindle, feed, plunge, pass, stepover, deflection, limited, xyStep}`:
  - n = vc·1000 / (π·D), within `machine.rpmMin…rpmMax`; a speed above the spindle's maximum is limited to it and the feed below follows from the chip load at that speed (Ø6 in MDF: 21,200 rpm on the default machine, 12,000 rpm and 6720 mm/min with a 12,000 rpm spindle);
  - **light machine** (`machine.light`, since 0.21.0; order fixed in 0.23.2): applied **last**, after the speed limit, the machine's feed cap and the deflection limit: the finished feed, plunge and depth per pass (drills: feed and peck) × `LIGHT_FACTOR` (0.5), rounded down (ten times finer below the usual step), so they are never more than half the rigid machine's values and the bend only gets smaller. Ø6 in MDF on the default machine: F6000 → F3000, plunge 1800 → 900, pass 6 → 3 mm; at 12,000 rpm without a feed cap: 6720 → 3360 mm/min. (0.21.0–0.23.1 scaled the chip load before the feed cap, so a capped feed hardly changed: F5940);
  - feed = n · flutes · fz, fz = fz6 · (D/6)^1.3 (the slope of the makers' chip load charts: MDF ≈0.25 at Ø6.35, ≈0.1 at Ø3.175, ≈0.04 at Ø1.6), capped at `machine.feedMax`; plunge = feed × the material's fraction;
  - V bits use half their diameter (they cut near the tip); drills use half the cutting speed, a feed per revolution of 0.1·fz6·D, plunge = feed, pecks one diameter deep;
  - pass = D × ap, at most ½ D below Ø3; stepover 40 % (15 % for ball noses);
  - **deflection limit**: `deflection(D, L, kc, ap, fz)` = F·L³/(3·E·I), F = kc·ap·fz, I = π(0.8·D)⁴/64, E = 600 GPa (carbide), L = stickout (`defaultStickout` = 3·D, at least 5 mm). Above `DEFLECTION_MAX` (0.02 mm) the pass comes down (to 0.1·D at least), then the chip load (to 30 % at least: thinner chips rub). V bits bend as their whole body. Returned as `deflection` and `limited`. The model covers the tool only: machine play and spindle compliance add to it;
  - **`xyStep`** (trochoidal XY strategy, flat and ball): advance per loop cutting with the whole flute length — with radial engagement ae the chip is fz·√(ae/D) thick, so ae = D·(DEFLECTION_MAX / bend at full flute depth)², within 0.05 mm … 0.1·D (usual trochoidal step); MDF Ø6 → 0.6 mm; 0 for V bits and drills;
  - rounded: 100 rpm, 10 mm/min, 0.1 mm (0.05 mm below 1 mm).
- `REACH` (3) — typical cutting length of flat and ball cutters, × D (used by the depth warning in `ui/paths-panel`).
- `DEFAULT_MACHINE` — 8000–24000 rpm, 6000 mm/min, rigid. `Machine`: `rpmMin`, `rpmMax`, `feedMax`, `light?`, `dwell?` (G-code spin-up wait, `core/post`).

**Depends on:** `core/types`.
