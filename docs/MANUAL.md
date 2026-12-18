# art_forge user manual

art_forge is a 2D CAD/CAM: it draws 2D vectors, turns them into milling toolpaths, simulates them and writes G-code for a 3-axis CNC router. It runs in a desktop browser: open the [online demo](https://playloud679.github.io/art_forge/) or `dist/index.html` from disk. Nothing is uploaded; projects stay on your computer.

> **Alpha software.** Check every program before cutting: run it in the simulation, then on the machine in the air (Z raised, spindle off) before the first real cut.

Every button and field has a tooltip, and the status bar at the bottom says what the current tool expects next. This manual gives the overall flow.

## The screen

![The Assistant tab: drawing tools on the left, a star selected on the sheet](manual/overview.png)

- **Left toolbar:** drawing and editing tools, shown only in the *Assistant* tab.
- **Sidebar, three tabs at the bottom:**
  - **Project:** page, material, machine zero, grid and snap, import/export;
  - **Assistant:** draw, edit, text, create 2D objects, align and transform the selection;
  - **Toolpaths:** toolpath list, simulation, toolpath settings, G-code.
- **Canvas:** the sheet of material in millimetres, with the machine zero marked by small X/Y axes.
- **Colour bar:** applies to the selected vectors and to new ones.
- **Status bar:** messages, cursor X/Y, size of the selection, interface zoom, version.

The grid icon at the right of the tabs switches to *compact mode*: every command becomes a small icon in the left toolbar.

## Your first job

1. **New:** set the material width W, height H and thickness Th.
   - Click a corner or the centre of the sketch to choose the job origin (machine X/Y zero).
   - Choose Zero Z: on the material *Surface* or on the *Bed*.
2. **Draw** in *Assistant*, or import a DXF/SVG in *Project → File*, or drop the file on the window.
3. **Select** the vectors to machine, open *Toolpaths*, pick an operation and a tool, set the depths and press **Create toolpath**.
4. **Simulate:** *Simulation → ▶ Play*, and *3D* to see the machined material.
5. **G-code:** choose the post-processor, press **Generate**, check the text and press **Download**.
6. **Save** the project (`.afg`) to change it later.

![New: material size, job origin and Zero Z](manual/new.png)

## Machine zero

The G-code coordinates are measured from the **sheet**, not from the part. *Project → Zero XY* (or the New dialog) puts the zero at a corner or at the centre of the sheet.

A part drawn 80 mm from the bottom-left corner starts at X80 in the G-code. To have the zero on the part:
- make the sheet the size of your material and place the part on it as it will sit on the machine;
- or move the part onto the corner you chose as zero.

Z: depths are always measured down from the material surface. With *Zero Z = Bed* the G-code is shifted up by the thickness.

## Drawing

Choose a tool and follow the status bar:
- click 1 places the object;
- each further click sets a size (and the angle).

While drawing you can type the values: Tab moves between fields, Enter confirms, Esc cancels. Dragging draws freehand.

- **Snap** (*Project*): to points (ends, midpoints, centres), to the grid, by a step in mm and in degrees.
- **Create 2D object** (*Assistant*): makes an exact rectangle, circle, polygon… from typed sizes and centre. Click the drawing or type the centre, then press *Create*.
- **Text:** type, pick a font in the list — move through it with the arrow keys and the preview follows — (the built-in *Sans*, which works in every browser and offline; about 1,900 Google Fonts families, downloaded when chosen, internet needed; the installed fonts in Chrome/Edge; or open a `.ttf`) set height, spacing, alignment and where it goes — X/Y of an anchor point (corner, side midpoint or centre of the text box), or «Place on page»: the text follows the cursor with its anchor snapping to ends, midpoints, centres and intersections, a click places it — while the preview on the page follows every change, then insert it. Text becomes closed vectors, ready for profile, pocket or V-carve.
- **Edit vectors:**
  - *Fillet* and *Chamfer*: click a corner;
  - *Offset*: click inside a shape to go inward, near its edge outside to go outward;
  - *Move*: base point then target, with optional copies;
  - *Nodes*: edit the points of a shape.
- **Selection** (*Assistant*):
  - position and size, rotation, mirror;
  - align with one click: by default the others align to the **last object clicked**, which stays put; or to the selection, or to the page;
  - distribute, boolean operations (union, subtract, intersect, exclusive);
  - join, close/open, reverse, rectangular and circular arrays.

## Toolpaths

![The Toolpaths tab: list, operation, tool and depths; the pocket of the star drawn on the sheet](manual/toolpaths.png)

| Operation | What it does |
|---|---|
| Profile outside / inside | Cuts along the vector, with the tool outside or inside it; tabs, allowance, finishing lap, spring pass |
| Profile on line | The tool centre follows the vector (engraving) |
| Pocket | Empties the area; with a shape inside another, machines the area between them |
| V-carve | V bit, depth following the width of the area; flat bottom where it reaches the maximum depth |
| Drilling | One hole per shape, at its centre, with pecking |

- **Several shapes:** how they combine:
  - area between them;
  - each on its own;
  - union, intersection, even/odd;
  - or *Pick areas*: Tab steps through the areas, Space includes or excludes one.
- **Tool:** type the diameter, rpm and feeds, or open **Library…**.
  - Pick the cutter shape, the material and your machine: spindle speed range, maximum feed and **Frame**.
  - Set *Max* to your spindle's real top speed: when the ideal speed is higher, the speed is limited and the feed is recomputed for the same chip per tooth.
  - *Frame = Light* is for hobby routers with a flexible frame (3018 class, aluminium profiles, spindles of 10,000–12,000 rpm): half the depth per pass and half the feed of a rigid machine.
  - It proposes starting values, reduced further where the cutter would deflect too much. Try them and adjust.
  ![The tool library: cutter shape, material, starting speeds and feeds, machine limits](manual/library.png)
- **Depth:** *Total*, *Pass* (each layer) and *Safe Z* (height for rapid moves).
- **Overcut:** appears for a profile whose depth reaches the material thickness (a through cut). The tool goes this much deeper, into the spoilboard, so no thin skin is left under the part. Default 0. Tabs keep their height above the bottom of the part.
- **Strategy XY** (trochoidal): for pockets and profiles in hard material. The tool enters with a helix and advances in small circles.
- **Cutting options:**
  - direction (climb or conventional) and allowance with its finishing direction;
  - ramp entry: on by default (empty field = 10 × the pass depth, a slope of about 6°), 0 for a straight plunge. From the second pass on, the tool comes down quickly to 0.5 mm above the depth already cut and feeds only the rest;
  - tabs that hold the part: number, width, height.
- **Toolpath list:**
  - click to select, ✓ to show or hide in 2D;
  - *Up/Down* changes the machining order;
  - *Update selected* rewrites a toolpath with new settings, or with the selected vectors when the box is ticked.

## Simulation

*Simulation* runs the selected toolpaths, or all visible ones, and shows the material removed. Drag the bar to scrub, *▶ Play* at 10–1000× real time, *3D* for the machined part (drag to rotate, wheel to zoom), *■ Stop* to close.

![Simulation in 3D: drilling, pocket, V-carve and outside profile with tabs](manual/sim3d.png)

## G-code and post-processors

*Generate* writes the selected toolpaths, or all of them when none is selected, in one program.

![The G-code section: post-processor, Generate, Download](manual/gcode.png)

| Post | For |
|---|---|
| `gcode_g17_mm` (default) | Generic G-code in mm, with G17 (called `gcode_arc_mm` before 0.23.3) |
| `gcode_mm`, `gcode_inch` | Generic G-code in mm or inches |
| `grbl_mm` | GRBL controllers |
| `mach3_mm` | Mach3, Mach4, LinuxCNC: numbered lines, automatic tool change T…M6 |
| `hpgl` | Plotters |

Every post writes straight moves (G0/G1): curves are cut as short segments, fine enough for the drawing, not as G2/G3 arcs.

- **Import .con…** loads your machine's own ArtCAM post-processor files, for example from an old ArtCAM install. They are kept in the browser, marked ★, and *Remove* deletes them.
- **Spin-up (s):** after the spindle starts (M3), at the beginning and after every tool change, the program waits this long (`G4 P`, in seconds) before cutting. Default 3 s, 0 = no wait; remembered in the browser. With Mach3, the option that reads G04 in milliseconds must be off.
- **Park Z:** before the last move back home (and for a tool change) the tool goes up to this height above the material, separate from the safe Z used between cuts. Default 20 mm; remembered in the browser.
- **Tool change:** with posts without a tool-change block (or with *Pause at tool change* ticked), the program stops with `M5`, a comment naming the next tool, `M0`. Fit the tool, set Z zero again and resume.

## Files

| File | How |
|---|---|
| Project `.afg` | New, Open, Save, Save as (Ctrl/Cmd+S, Ctrl/Cmd+O); also drop it on the window |
| DXF, SVG | *Project → File → Import*, or drop on the window (DXF: lines, circles, arcs, polylines) |
| DXF export | *Project → File → Export DXF* |
| G-code | *Toolpaths → G-code → Download* |

*Project → File → Example* loads a sample project.

## Keyboard

| Key | Action |
|---|---|
| V | Select |
| N | Edit nodes |
| P | Polyline (Enter finishes, C closes) |
| R / Shift+R | Rectangle / rectangle from the centre |
| C | Circle |
| E | Ellipse |
| G | Polygon |
| S | Star |
| A | 3-point arc |
| Shift+F / Shift+C | Fillet / chamfer |
| O | Offset |
| M | Move |
| F | Fit the drawing in the window |
| Arrows, Shift+arrows | Nudge the selection by 1 mm (by the grid when snapping to the grid), ×10 with Shift |
| Delete | Delete the selection (in *Toolpaths*: the selected toolpaths) |
| Esc | Cancel the current command |
| Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z or Ctrl/Cmd+Y | Undo, redo |
| Ctrl/Cmd+A, C, X, V, D | Select all, copy, cut, paste, duplicate |
| Ctrl/Cmd+S, Shift+Ctrl/Cmd+S, Ctrl/Cmd+O | Save, save as, open |

## Scripting

Not needed to use art_forge: the page also has a scripting API for automated tests and automation, described in [`modules/ui/api.md`](modules/ui/api.md).
