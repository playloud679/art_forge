# core/tools

**Source:** `src/core/tools.ts` · **Tests:** `tests/tools.test.ts`

Built-in tool library and cutting data computed from the material.

- `MATERIALS` — 12 materials (softwood, hardwood, MDF, plywood, acrylic, polycarbonate, PVC foam, HDPE/POM, aluminium composite, aluminium, brass, foam), each with cutting speed `vc` (m/min), chip load `fz6` (mm/tooth for a Ø6 tool), depth per pass `ap` (× D) and plunge fraction. `materialById` falls back to the first. Typical carbide router values: starting points, not guarantees.
- `LIBRARY` — tools by shape (`ToolShape`: flat, ball, vbit, drill; `SHAPE_LABEL`): flat Ø1–12 (2 or 3 flutes) plus single-flute Ø3–8, ball Ø1–12, V bits 20°–120° Ø3.175–25, drills Ø1–10. Names are unique.
- `cutData(tool, material, machine)` → `{spindle, feed, plunge, pass, stepover}`:
  - n = vc·1000 / (π·D), within `machine.rpmMin…rpmMax`;
  - feed = n · flutes · fz, fz = fz6 · (D/6)^0.8, capped at `machine.feedMax`; plunge = feed × the material's fraction;
  - V bits use half their diameter (they cut near the tip); drills use half the cutting speed, a feed per revolution of 0.1·fz6·D, plunge = feed, pecks one diameter deep;
  - pass = D × ap; stepover 40 % (15 % for ball noses);
  - rounded: 100 rpm, 10 mm/min, 0.1 mm.
- `DEFAULT_MACHINE` — 8000–24000 rpm, 6000 mm/min.

**Depends on:** `core/types`.
