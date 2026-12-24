# Phase 7: Feeds, stops, cost

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Afterward you can:** open an agency's timetable, see its transit routes and stops with their hours and frequency, edit a copy of any of them, and ask what a network costs, how its stops are spaced, how long transfers take and how far people get by transit, for today's network and for a proposal.

**Status:** built 2026-12-23.

## Choices

### Transit feeds
1. **A feed is a layer.** Drop the agency's GTFS file on the window. Nothing is asked: it is recognized, read in the background and added in one undo step. Several can be open at once, and the file is saved with the project.
2. **One date stands for each type of day,** starting with the busiest weekday, Saturday and Sunday in the feed. They are set per feed, not per project, because two feeds rarely cover the same dates.
3. **Its panel** has the dates, what is wrong with the file, its transit routes with an eye for each, and Look. Colors come from the feed.
4. **Choosing one of its transit routes,** in that list, on the map or in the table, shows its hours and frequency, trips, run time and length. Choosing a stop shows which transit routes serve it.
5. **A frequency** is that of the best part of the day in one direction, one that lasts an hour or more with at least three trips. It is measured at the stops, from the times trips get there: patterns that share a stop count together, and trips at the same minute count once. It is the average time between trips, to the minute, so a timetable that wobbles around 15 minutes is a 15-minute route. A transit route has the frequency of its best served stops. The parts of the day are in Settings, and a period starts where the times between trips change, not exactly at those hours.

### Edit a copy
6. **Edit a copy** makes a transit route of the feed's: number, name, mode, color, paths, stops with their codes, and a schedule with exactly as many trips on every type of day. Stops already in the project are used again.
7. **It takes the original's place.** It says which transit route it replaces, which can be changed or cleared. The original leaves the map and every analysis of all transit routes. Choosing the original by hand in an analysis still works, so today's network can be compared with the proposal.

### Choosing transit routes
8. **Every analysis of transit routes offers the project's own and each feed's,** all together, a feed as a whole, a group, or one by one.

### Service and cost
9. **One rate and one set of rules** for feeds and drawn transit routes: Settings, Cost. Feeds with vehicle assignments use the layovers in them.
10. **Vehicles of a drawn transit route** come from its cycle time and frequency, those of a feed from the trips under way at once. The method line says so. Since phase 10, a bus that a feed shares between transit routes counts for each only while it works there: [plan 8.6](README.md#where-the-plan-went).
11. It draws nothing on the map.

### Stops
12. **A dot for each stop,** colored by trips on the day and sized by boardings when there are counts. The table has each stop's trips, frequency, distance to the next stop, and the neighbor it could be combined with.
13. **For chosen stops it also shows transfers:** the middle wait from each arriving transit route to each departing one, by direction, with the shortest and longest.
14. **A transfer needs two minutes,** or as long as the walk between two of the chosen stops when that takes longer, at the walking speed in Settings. A wait over two hours is no connection.
15. **Drawn transit routes show no waits.** Their clock times are made up.

### Reach by transit
16. **On foot, or on foot and transit.** By transit it uses the chosen transit routes, leaving any time in a period (7 to 8 a.m. unless changed), and shows the middle travel time over departures every two minutes, as the current app does.
17. The way to a stop is at most half a mile, from it a quarter mile, and between stops a quarter mile, in a straight line with 30% added for the way streets run. At most two transfers. (Since 2026-12-23 each takes two minutes at least, as in 14.)

### Riders
18. **Average boardings** on weekdays, Saturdays and Sundays are typed on a transit route or stop, or pasted into the table, or added from a CSV that names them by number, id, name or stop code. A CSV without places is added at once; one with places can become features, a layer or riders. What finds no match is listed. A copy gets the count too, and a CSV of trips, headways or several months is not taken for one.

### Hours chart
19. **The table of transit routes can be shown as Hours:** a bar for each on one clock, darker where it is more frequent, for a type of day.

### Export
20. **GTFS** writes the drawn transit routes as a feed. It asks for the agency's name, website and time zone and the dates, starting with those of the last export or of a feed that is open. Transit routes without two stops or without trips are left out, and named.
21. **A selected feed can be exported as shapes** too: its transit routes and stops, or the chosen ones.

## Different from the current app

| | Current app | Version 3 | Why |
|---|---|---|---|
| Rate per hour, layover | $150, 10 minutes | $200, 15% of running time. Since 2026-12-23: 13% of revenue hours | Decided at gate G3 |
| Vehicles of a transit route with several patterns | Added together | The most needed at any one time | Patterns that run at different hours share vehicles |
| Reach by transit | Leaves out who could simply walk | Includes them | People walk when that is quicker |
| Waits | Not shown | New | |
| Exported feed | One trip for each frequency | Every trip written out | Every program reads it the same way |
| Frequency for Coverage | The feed's headway in fixed parts of the day | The same rule for feeds and drawn transit routes | A copy must give the same answer |

## How it was checked
- The current app's recorded answers for its own timetable tests are the same here (`test/gtfs*.test.ts`), and its trip planner gives the same arrivals.
- `test/fixtures/timetable.ts` is a small timetable whose trips, hours, cost and transfers can be counted by hand. Copies, two feeds at once, and an export that is loaded back have exactly its trips.
- With the public feeds of Denver, Boston and Minneapolis, every one of the 441 transit routes keeps its trips on each type of day when copied. Denver's frequencies come out as a planner would say them: 15 minutes on its A line and on route 0, 10 on weekdays on route 15.
- Denver's feed (21 MB, 131 transit routes, 8,000 stops) is on the map in 7 seconds. Coverage of all of it takes 7 more, Stops and Service and cost under one. The page never stops for more than a quarter of a second.
- The new panels, dialog and tables were checked for accessibility in both themes.

## Files

| File | Holds | Class |
|---|---|---|
| `src/engines/gtfs/` | Reading, copying, drawing, networks, waits, writing | S |
| `src/engines/raptor.ts` | The trip planner | S |
| `src/engines/circles.ts` | The outline of thousands of circles | P |
| `src/data/feeds.ts` | Open feeds in the worker | P |
| `src/feeds.ts` | What the page knows of each feed | P |
| `src/project/routes.ts` | Which transit routes an analysis is about | P |

## Worth knowing
- A transit route of a feed is named `layer/route` in results, so two feeds can use the same ids.
- The worker keeps the feeds it read last. What the map and table need is kept in the browser's cache, so opening a project does not read the feed again.
- A feed's file never changes. Its settings do, and belong to the layer.
