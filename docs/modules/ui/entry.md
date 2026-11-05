# ui/entry

**Source:** `src/ui/entry.ts` · **Tests:** none (browser check)

`DataEntry` — floating number inputs that follow the geometry being drawn. Values track the mouse until the user types one; that field is then locked (`locks`) while the others stay free. Tab cycles fields, Enter accepts, Escape cancels. Math lives in `core/entry`.

Field positions (`EntryField.x/y`) are rendered canvas pixels; `show()` divides them by the interface zoom `--uiz` (`ui/shell`) before writing `left`/`top`, since CSS lengths inside `<html>` are scaled by it.

`show(fields, avoid)`: `avoid` are screen points (the editor passes the pointer and the snapped target); a field that would come within `AVOID_PX` (28 px) of one is pushed out by the shortest way (two passes over the points), so the fields never cover where the user is pointing.

`typeInto(ch)`: the editor calls it for a digit, `.`, `,` or `-` typed while the fields are shown but none of them (and no panel field) has the focus; it focuses the focused-else-first field, replaces its value with `ch` and fires `input`, so the value locks as if typed there.
