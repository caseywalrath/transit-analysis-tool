# Phase 7b: drawing controls

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Status:** built, 2026-12-23, from the lead's notes on drawing.

## Changed

| Note | What was done |
|---|---|
| Say what each analysis is | A sentence on hover in the Analyze menu and in the right-click menu, also for one that cannot be chosen yet. This is the one place with sentences on hover; they are in `src/ui/about.ts` |
| Points one at a time | Placing a point or stop goes back to Select with it chosen, as a line does. **Shift+click** keeps the tool for the next one |
| Point and Stop off center | The choice sits right under its button, and stays there while the rest of the bar comes and goes |
| Right angles | Hold **Shift** while drawing a line, a polygon or a measurement. The next stretch goes straight on or square to the last, and the first one along the window. The last corner of a polygon also lands where the closing side is square. Not along streets, which decide for themselves |
| A point in the middle of a stretch | A small dot in the middle of each stretch of the selected line or polygon. Click it for a point, drag it to pull one out. Dragging anywhere else on the line still works |
| Bends | **Ctrl** (Cmd on a Mac) and drag a stretch or its dot. Ctrl+click on the dot bends it by a usual amount, or straightens it. **Bend** in the right-click menu does the same without the keyboard. Once bent, dragging the curve changes the bend. It stops at straight, and where it runs on from its neighbor without a corner, unless Alt is held |
| Two Deletes | A right-click on a point shows only what can be done to that point: Split here and Delete point. Anywhere else there is one Delete, for the whole drawing |
| Change to drawing | Now **Change to line**. It takes away the number and schedule of a transit route and keeps its line and stops |
| Split a line | It existed, but not for a transit route, which is what the Line tool draws unless the switch is off. **Split here** now works on a transit route that follows one line. Both parts keep the schedule, each has the stops on its part, and a stop at the cut is on both. Run times are shared out by length. Riders counted on the whole belong to neither part, so they are dropped |
| Shapes | The Polygon tool offers Freeform, Rectangle, Square, Hexagon and Circle, remembered. Click twice, or press and drag. Rectangles and squares go from corner to corner, hexagons and circles from the middle outward. They stand upright in the window, also when the map is turned. A circle shows its radius while drawn |

## Choices

1. **A bend is one number**, how far the middle lies from the straight line as a share of half its length. CAD programs do the same. Roads are made of straight stretches and circular curves, so an arc fits better than a free curve with two control points, and there is nothing to adjust but the middle.
2. **Half a circle is the most** one stretch bends.
3. **The curve is saved as points too**, so every analysis, export and map drawing works without knowing about bends. The bend is saved beside it, so that the ends can move and the curve keeps its form.
4. **A circle is four quarter bends.** It stays editable like any polygon, and dragging one of its points makes it something else.
5. **Merging polygons** keeps the outline and drops the bends, whose ends may be gone.
6. **The dots hide** where a stretch is short on the screen, where points are crowded, and under a stop.
7. **A transit route with a separate way back** is not split, since the cut on the other drawing would be a guess.

## Where

| File | What |
|---|---|
| `src/engines/arcs.ts` | Arcs, right angles, regular shapes |
| `src/project/shape.ts` | Legs of lines and of polygon sides, with their bends: `middlesOf`, `cutMiddle`, `setBend`, `bendsFor`, `sideNear`, `figureOf` |
| `src/project/transit.ts` | `splitTransitRoute` |
| `src/map/tools/draw.ts`, `edit.ts` | Shift, shapes, dots, pulling bends |
| `src/ui/about.ts` | What each analysis is |

`bends` on route and polygon features is optional, so saved projects open as before without a new version.
