# Phase 3: transit routes

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Afterward you can:** turn what you draw into transit routes with a schedule, stops, directions and short turns, and see length, vehicles and cost per year as you change them.

## Choices

### Becoming a transit route
1. **Gate G2:** a **Transit route** switch on the drawing bar, on for the Route tool and off for Line, remembered for each. (Changed by L15: [Line and Point tools](4a-drawing-tools.md).)
2. **Any line or route feature** has a Transit route field in its details: None, New, or an existing one. Several can be changed at once.
3. **Added to an existing transit route,** a drawing whose ends lie within half a mile of the main path's ends becomes the way back. Any other becomes a pattern.
4. **Change to line** in ⋯ goes the other way and keeps the stops.
5. A drawing named "15 Colfax" gives number 15 and name Colfax. The first unused of eight colors is chosen. New schedules run weekdays, 6 a.m. to 10 p.m., every 30 minutes.

### Directions and patterns
6. **Directions:** One way, Both ways, or Separate paths. Separate paths copies the drawing, reversed, to be changed by itself. Going back deletes the copy.
7. **A path that ends within 300 feet of its start is a loop** and starts out running one way.
8. **Direction names follow the path** (Eastbound, Clockwise) until renamed.
9. **A pattern runs along part of the path,** between two stops, or along a drawing of its own. The Pattern, From and To fields exist only once there are two.
10. **Both** edits both directions. Choosing one direction or pattern narrows the schedule, run time, length and the highlight on the map to it. The transit route's own schedule is the main pattern's; others keep one only where it differs.
11. A click on a path of the selected transit route shows that path's points.

### Stops
12. **Place** offers cross streets, five spacings and None. At a spacing, a stop moves to a cross street within 40% of the spacing. New stops replace the old ones, but a stop within 100 feet, also another transit route's, is used again.
13. **A point put right on a path is a stop there.** Dragged more than 150 feet away, it is not. (Changed by L16: only a stop joins. [Line and Point tools](4a-drawing-tools.md).)
14. If a path moves away from its stops, the details say so and offer to remove them.

### Speed, run time and cost
15. **Speed and run time are one thing seen two ways.** Typing a run time changes the speed shown, and typing a speed replaces run times. An unchanged speed follows the mode.
16. **Cost settings** are in the project panel once there is a transit route. A rate for one transit route is set in the table.
17. **Gate G3:** $200 per revenue hour, layover 15% of the round trip (since 2026-12-23: 13% of revenue hours, about the same), 255 weekdays, 52 Saturdays and 58 Sundays.
18. **Method:** the current app's formulas, with both directions always counted. A one-way path that is not a loop also pays for vehicles coming back empty.

## Files

| File | Holds | Class |
|---|---|---|
| `src/engines/schedule.ts`, `cost.ts`, `stopPlacing.ts` | Periods of the day, cost, stops along a path | P |
| `src/project/transit.ts` | Every rule above that changes a project | P |
| `src/data/crossStreets.ts` | Named streets around a path, from OpenStreetMap | P |
| `src/ui/schedule/` | The schedule control | I |
| `src/ui/details/TransitRouteDetails.tsx`, `CostSection.tsx` | The panels | P |

## Done when

Section 9.3 of the main plan, plus browser tests for choices 1 to 16 in `test/e2e/routes.spec.ts`.
