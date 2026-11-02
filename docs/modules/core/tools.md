# core/tools

**Source:** `src/core/tools.ts` · **Tests:** `tests/tools.test.ts`

Built-in tool library and cutting data computed from the material.

- `MATERIALS` — 13 materials (softwood, hardwood, MDF, plywood, acrylic, polycarbonate, PVC foam, HDPE/POM, aluminium composite, FR4/PCB, aluminium, brass, foam), each with cutting speed `vc` (m/min), chip load `fz6` (mm/tooth for a Ø6 tool), depth per pass `ap` (× D), plunge fraction and specific cutting force `kc` (N/mm²). `materialById` falls back to the first. Typical carbide router values: starting points, not guarantees.
- `LIBRARY` — tools by shape (`ToolShape`: flat, ball, vbit, drill; `SHAPE_LABEL`): flat Ø1–12 (2 or 3 flutes) plus single-flute Ø3–8, ball Ø1–12, V bits 20°–120° Ø3.175–25, drills Ø1–10. Names are unique.
- `cutData(tool, material, machine)` → `{spindle, feed, plunge, pass, stepover}`:
  - n = vc·1000 / (π·D), within `machine.rpmMin…rpmMax`;
  - feed = n · flutes · fz, fz = fz6 · (D/6)^1.3 (the slope of the makers' chip load charts: MDF ≈0.25 at Ø6.35, ≈0.1 at Ø3.175, ≈0.04 at Ø1.6), capped at `machine.feedMax`; plunge = feed × the material's fraction;
  - V bits use half their diameter (they cut near the tip); drills use half the cutting speed, a feed per revolution of 0.1·fz6·D, plunge = feed, pecks one diameter deep;
  - pass = D × ap, at most ½ D below Ø3; stepover 40 % (15 % for ball noses);
  - **deflection limit**: `deflection(D, L, kc, ap, fz)` = F·L³/(3·E·I), F = kc·ap·fz, I = π(0.8·D)⁴/64, E = 600 GPa (carbide), L = stickout (`defaultStickout` = 3·D, at least 5 mm). Above `DEFLECTION_MAX` (0.02 mm) the pass comes down (to 0.1·D at least), then the chip load (to 30 % at least: thinner chips rub). V bits bend as their whole body. Returned as `deflection` and `limited`. The model covers the tool only: machine play and spindle compliance add to it;
  - rounded: 100 rpm, 10 mm/min, 0.1 mm (0.05 mm below 1 mm).
- `REACH` (3) — typical cutting length of flat and ball cutters, × D (used by the depth warning in `ui/paths-panel`).
- `DEFAULT_MACHINE` — 8000–24000 rpm, 6000 mm/min.

**Depends on:** `core/types`.
