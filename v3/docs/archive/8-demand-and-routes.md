# Phase 8: demand, route scores, travel times, forecasts, layers

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Afterward you can:** see where transit demand is and where no transit reaches it, score each transit route by how well it connects that demand, get travel times between places or across a region, use a population forecast, color and filter shapes from a GeoPackage, add places from a map, and add an agency's timetable without looking for the file.

**Status:** built 2026-12-23. The lead decided G4a and G5 that day.

## What the lead decided

| Question | Answer |
|---|---|
| What the old Corridor scores are for | Applied transit propensity: how the service as it is meets likely demand. Renamed **Route scores** |
| How a transit route is scored (changed in [8a](8a-after-studies.md)) | How many likely riders and destinations it connects, there and back, averaged over the day. Demand, frequency, hours, both ways and directness stand beside it |
| Comparing corridors apart from their timetables | A switch: as scheduled, or the same frequency, hours and speed for all. Lines without a schedule are scored only that way |
| Which demand score (G5) | Residents per acre, adjusted for how much each group rides, plus twice the jobs |
| Census areas or hexagons (G5) | Hexagons, filled from census blocks |
| Census figures, Travel times, timetables from a catalog (G4a) | All three |

## Choices

### Demand
1. **Demand per acre** is residents, adjusted by how many vehicles are at home, plus two for each job. The adjustment is each group's share of commutes by transit, divided by everyone's, in the metropolitan region that each place is in (table B08141, combined statistical areas of July 2023), so a map across two regions uses each one's own. A household's vehicles are the only group used, because the others overlap with it.
2. **A ratio is pulled toward 1** by its margin of error: by the square of its distance from 1, over that plus its variance. Where nobody rides, there is no adjustment.
3. **Classes are fixed** at 5, 10, 20 and 40 per acre, so two maps mean the same.
4. **Hexagons** of 0.3 square miles lie on a fixed grid. Each block's people and jobs go to the hexagon that holds its inside point. A block's share of its census area's residents today is its share in 2020. Hexagons without anybody are not drawn.
5. **Supported frequency** takes homes per acre (3, 6 and 12) or jobs per acre (4, 8 and 13), whichever is better, for a trip every 60, 30 and 15 minutes. These are the limits of Rhode Island's transit agency, as compared with others in [another agency's 2025 standards](https://www.cdta.org/sites/default/files/CDTA%20TDP%202025%20Standards.pdf) (Table 1). The first pair is also that of the Transit Capacity and Quality of Service Manual, 3rd edition.
6. **Not near transit** counts only the blocks that a transit route does not reach, by Coverage's own distances.

### Route scores
Since [8a](8a-after-studies.md), every transit route is scored with the same frequency, hours and speed.

7. **Places** are stops within 0.13 miles of each other, so the two sides of a street are one. Each block near the transit route belongs to its closest place.
8. **Between two places**, at every moment from 5 AM to midnight: the wait for the next trip and the ride, riding on through the end of the line if that is how it gets there. Moments when walking is quicker, or nothing runs, count as nothing. Every minute takes 5% off (half is left after 14 minutes).
9. **There and back:** the two directions are multiplied and the square root taken, so a one-way loop pays for its way around.
10. **The score** is the demand that the average likely rider can get to, by 8 and 9. Riders are the adjusted residents near the transit route; what they can get to is the demand score. It does not depend on which other transit routes are chosen.
11. **Transfers are left out.** A shuttle that only feeds another transit route scores low.

### Travel times
12. **A trip** is a walk of half a mile at most, the wait, up to three vehicles, and a walk. Its time is the median of leaving every two minutes of the period (every five for the map, whose every hexagon is a start). Two hours is the longest shown.
13. **To a place** counts back from arriving in the period, because people care when they get there.
14. **Jobs within reach** counts jobs up to a quarter mile from a stop, as in Reach by transit, and those beyond the edge of the map too. The headline is the median resident, not the middle of the map.

### Forecasts
15. A layer with residents or jobs in a year to come is a forecast. Its columns are recognized by name (such as `pop_2050`, `EMP45`, `chg_2040`) and can be corrected in its details. Densities, shares and households are passed over.
16. A zone's change is shared among the census blocks inside it by who is there today, evenly where nobody is. A block belongs to the zone that holds its inside point; a zone too small to hold one has the closest.
17. The project has a forecast in Settings, and every result can have its own. The year joins the result's name. Margins of error are not shown for a future year, because the forecast's own is unknown.
18. Households and every group grow with residents: household size and shares stay as they are today.

### Layers
19. **GeoPackage:** each layer is a switch in the panel, and tables without shapes can be added too. A file made by any program opens, whatever its projection.
20. **Color by** takes any column: five classes with equal numbers of shapes for numbers, a color of its own for each of the most common values for text. **Filter** takes any number of conditions, and applies to the map, the legend, the table and exports alike.

### Places
21. Places come from OpenStreetMap by way of Overpass, for the part of the map that shows, up to 2 square degrees. Each kind becomes a layer named for it. **Refresh** asks again for the same area and is one step to undo.
22. A point is left out where the same name is mapped as grounds within a quarter mile, so that a hospital is not counted twice.
23. Overture's places were tried and not used: too many are doubled or not what their kind says.

### Timetables
24. The list is the [Mobility Database](https://mobilitydatabase.org)'s, which keeps a copy of each timetable every day. The ones whose area is most like what the map shows come first. Its license is a link in the details.
25. The last day of each is read from its calendar alone, through a few small reads of the ZIP, so that an expired one can be told before adding it.

## The evidence for the route score

This is what was known when phase 8 was built. [8a](8a-after-studies.md#the-route-score-without-the-timetable) has the ranges, what other research says, and the change that followed.

Compared for 59 bus routes of one large agency, whose average weekday boardings and timetable are public (Utah Transit Authority, fall 2026). The figures are how closely the order by each measure follows the order by riders: 1 is the same order, 0 is none.

| Measure | Riders | Riders per hour of service | Riders per trip |
|---|---|---|---|
| 2.x's corridor score: average of nine ranked factors within half a mile | 0.47 | 0.52 | 0.45 |
| Demand near the transit route, per mile | 0.65 | 0.54 | 0.47 |
| **Route score, as scheduled** | **0.86** | **0.56** | **0.63** |
| Route score, same service for all | 0.67 | 0.43 | 0.60 |
| Trips a day alone, added after a second test | 0.88 | | 0.49 |

A made-up one-way loop of 3.4 miles around downtown is first of 60 by 2.x's method and 41st by this one. Half a minute more or less in how quickly time discounts a trip changes little: 0.88 at 3% and 0.87 at 8% a minute.

### A second agency

Tested after phase 8 was published, on 119 bus lines of Washington, DC (WMATA). Riders are the ridership score for each line in [WMATA's own appendix](https://www.wmata.com/content/dam/wmata-com/migrated-assets/initiatives/plans/better-bus/upload/bbnr_existingconditions_appendix_073123.pdf) (fiscal year 2022). The timetable is September 2024's, from before the routes were redesigned.

| Measure | Riders | Riders per trip |
|---|---|---|
| Trips a day alone | 0.92 | 0.61 |
| **Route score, as scheduled** | **0.77** | **0.61** |
| Route score, same service for all | 0.49 | |
| WMATA's population served | 0.47 | 0.51 |

What the two tests show:

- The score is not a forecast of riders. Most of its match with them is how much service runs, and trips a day alone does as well or better. Agencies put more service where the riders already are.
- With the timetable taken out, the score does about as well as WMATA's own measure of population served.
- It is too low for lines that feed Metrorail, because transfers are not counted, and too high downtown, where rail and walking compete.
- Its use is to set demand beside service, not to rank by riders.

The years of the riders and the timetable differ in Washington, and two agencies are not every agency.

## Different from the current app

| Current app | Version 3 |
|---|---|
| Transit Propensity: nine factors with weights, scored against what is selected | One demand figure per acre, the same wherever it is asked |
| Corridor Scoring: the average of those factors within half a mile, by residents | Route scores: the demand a transit route connects, as it runs |
| Projections: a CSV by tract or block group, spread by area | Any agency's zones, spread by who lives and works there |
| GeoPackage: sql.js from another site | Our own reader, part of the app |
| Places: shown for the map's area, not kept | A layer that stays in the project, with Refresh |

2.x's recorded answers for its nine factors are not reproduced, on purpose: the method was not carried over.

## How it was checked

- **Route score:** the evidence above was worked out apart from the app. As built in phase 8, the app gave 0.86 for the same 59 transit routes.
- **Demand:** in the reference project the hexagons add up to the residents and jobs counted for the same area, and leaving out what transit is near takes away as many residents as Coverage finds near.
- **Travel times:** as quick as the router that 2.x's recorded trips were checked against, in made-up timetables; each trip's walk, wait and ride add up to its time.
- **Forecast:** a zone's change is there once, whichever analysis counts it. Zones that lose more than they have, and zones too small to hold a block.
- **Files:** a GeoPackage with a table, several projections and an empty layer; a regional file of land use with a filter and colors.
- **Timetables:** the live list (2,875) and three agencies' files. **Places:** the Swiss server of OpenStreetMap, because the two servers the app uses did not answer that night.
