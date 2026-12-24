# Phase 2: drawing

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Afterward you can:** draw points, lines, routes that follow streets, polygons and text; reshape them; measure; select by box; duplicate, merge and split; and set how things look, one at a time or many together.

## Choices

### Drawing
1. **A tool draws; Select edits.** Point stays active so several can be placed. Line, route, polygon and text go back to Select when done, with the new drawing selected.
2. **Click adds a point. Double-click, Enter or Finish ends. Esc cancels.** Undo (Ctrl+Z) or Backspace takes back the last point. Clicking the first point closes a polygon or a loop.
3. **Choosing another tool keeps the drawing** if it has enough points. Work is lost only on Esc.
4. **Snapping:** to points, then line ends and corners, then along lines, within 10 pixels. Alt turns it off.
5. **A route feature follows streets one leg at a time.** Moving a point asks only for the two legs beside it. The **Follow streets** switch applies to the legs drawn next, and each leg remembers it. (The Route tool becomes part of Line: [Line and Point tools](4a-drawing-tools.md).)
6. **No street answer:** the leg is drawn straight and the bar shows "Street routing failed" with Retry.
7. **Measure** draws like a line and is never saved. It shows length, and area once closed.

### Editing
8. **Only what was already selected moves.** A drag that starts anywhere else pans the map, so the map can always be moved.
9. **Points and text:** drag to move. If several are selected, all of them move.
10. **Lines, routes and polygons:** handles at the points. Drag one to move it. Drag the line itself to pull a new point out of it; a ghost handle under the pointer shows that this is possible.
11. **Click a handle, then Delete,** removes that point. Right-clicking a handle has Delete point and Split here.
12. **Shift and drag** selects with a box and adds to the selection.
13. **Every gesture is one undo step.** Street legs still loading are shown straight and join the same step when they arrive.

### Several things
14. **Merge** (2 or more lines, 2 or more polygons): the first selected keeps its name and look. Undo replaces Unmerge.
15. **Split here** is in the right-click menu of a line or route, at the spot clicked.
16. **Duplicate** (Ctrl+D) puts the copy on top, selected.

### Dropped from 2.x
Split out a section (split twice instead), unmerge (undo), copy attributes (select several and edit once), the separate box select tool, warnings before each delete.

## Files

| File | Holds | Class |
|---|---|---|
| `src/project/shape.ts` | Pure edits of one drawing: move, insert, remove a point; close; merge; split; legs of a route feature | P |
| `src/data/streetRouting.ts` | One leg along streets from OSRM, second server, cache | P |
| `src/map/snap.ts` | What a position snaps to. Pure | P |
| `src/map/tools/` | `draw.ts`, `edit.ts`, `box.ts` | P |
| `src/ui/toolbar/` | Tool buttons, drawing bar | I |
| `src/ui/details/` | Look section, icon picker, length, area | I |
| `src/ui/actions.ts` | Duplicate, merge, split, delete point | I |

`view.drawing` tells the bar what is being drawn. `mapCommands` carries Finish, Undo point, Cancel and Retry back.

## Done when

Section 9.2 of the main plan, plus browser tests for each numbered choice above.
