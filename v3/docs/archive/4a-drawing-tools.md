# Line and Point tools

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Status:** decided and built on 2026-12-22 (L15 and L16). Changed by [phase 5a](5a-after-testing.md): Site is gone, so Point offers only Point and Stop.

**Afterward you can:** see and choose what you are about to draw before drawing it: whether a line follows streets and becomes a transit route, and whether a point is a plain point, a stop or a site. One line can run partly along streets and partly not.

Both tools work the same way: choosing the tool opens a bar under the toolbar with its choices, which stay as last left.

![The Line tool before drawing, following streets, going straight, and following streets again](line-tool.png)

![Point chosen, with Point, Stop and Site in the bar](point-tool.png)

Pictures from a working mock-up. The tools and words are as decided; the mock-up's code was not kept.

## Choices

### Line
1. **Line replaces Line and Route** in the toolbar. "Route" now only ever means a transit route.
2. **Choosing Line opens the bar under the toolbar at once,** with two switches: **Follow streets**, then **Transit route**. Not "Street routing": beside "Transit route" it would use one word for two things.
3. **After the first click** the length, Undo point and Finish join the bar on the right. The bar starts at the toolbar's left edge, so the switches never move. In a narrow window it wraps.
4. **Follow streets applies to what is drawn next.** Each stretch remembers it, as now. Switching it also redraws the preview to the pointer.
5. **Both switches are on the first time,** and each then stays as last left, for every project in this browser.
6. **All four combinations are normal:** a bus route, a rail line, a bike route along streets, a plain line.
7. **Keys:** L chooses Line. R flips Follow streets while Line is chosen, so the pointer can stay on the map. R does nothing with another tool.
8. **A stretch can be changed afterward:** right-click it, **Follow streets**, checked when it does. One undo step. This is new; today a stretch keeps what it was drawn with.
9. **Clicking the first point closes the line and finishes it,** as Line does today, along streets when that is on. Alt still places a point there without closing. Its first point is then its last one too: moving it keeps the line closed.

### Point
10. **Choosing Point opens the bar with Point, Stop and Site,** one of them chosen. Point the first time, then as last left. No other words or buttons: each click places one, and the tool stays.
11. **What is chosen is what is placed.** Only a stop joins a transit route it is put on, whether placed or dragged there. A plain point or a site put on one stays what it is. This changes choice 13 of [phase 3](3-transit-routes.md), where any point put on a path became a stop.
12. **Names follow the choice:** "Point 1", "Stop 1", "Site 1", each numbered on its own.
13. **Type stays in the details,** to change one later or several at once. Its first option reads "Point" instead of "None", the same word as in the bar.
14. Until phase 5 a site only looks different. Then it shows its residents and jobs, so placing one becomes the start of an analysis.

### The others
15. Text has no bar. Polygon and Measure keep theirs as it is: it opens with the first click.

## How

Saved projects do not change, so there is no migration. A line with at least one stretch along streets is saved as `type: 'route'`, and one without as `type: 'line'`, as both are now. Nobody sees the difference.

| File | Change |
|---|---|
| `src/drawSettings.ts` | The two switches and the kind of point, kept through `src/storage.ts` under new keys, so an earlier Transit route choice for one tool does not carry over |
| `src/ui/toolbar/Toolbar.tsx`, `src/ui/shortcuts.ts` | No Route tool; R flips Follow streets |
| `src/ui/toolbar/DrawingBar.tsx`, `src/ui/shell.css` | Switches first and always there for Line; the rest once something is drawn. `Segmented` for Point. Left edge with the toolbar |
| `src/view.ts` | `Tool` loses `route`. `drawing` stays null until the first click |
| `src/map/tools/draw.ts` | Line always draws in legs. `finish` picks the saved type. `place` gives a point its `role` |
| `src/project/transit.ts` | `joinStops` takes only points that are stops already, and no longer turns others into stops |
| `src/project/shape.ts` | Setting whether one leg follows streets. For a `line`, every point becomes a clicked point first, under the same id, so transit routes keep it. Loops along streets stay closed |
| `src/ui/actions.ts` | Follow streets in the right-click menu of one line or transit route, for the stretch under the pointer. Not at a point, where two stretches meet, nor for walking links |
| `src/project/items.ts`, `src/project/add.ts`, `src/project/shapesOut.ts`, `src/ui/TableArea.tsx`, `src/ui/list/Mark.tsx` | "Line" as the name and type of both, one mark. New ones are numbered together. New points are named for their kind |
| `src/ui/details/Details.tsx` | "Point" instead of "None" under Type |

## Done when

- Browser test: a point, a stop and a site placed on a transit route; only the stop joins it. Each placing is one undo step.
- Browser test: on, off and on again in one line, finished as one transit route; undone in one step.
- Browser test: both switches show before the first click, do not move after it, and are remembered after a reload.
- Browser test: a stretch of a finished line, and of a plain one, is switched to follow streets and back.
- Unit tests: setting a leg on both saved types; a line with no street legs is saved as `line`.
- Projects and sessions saved before this still open, with their names unchanged.
- No "Route" is left on screen for a drawing.
