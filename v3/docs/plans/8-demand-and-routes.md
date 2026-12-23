# Phase 8: demand, route scores, travel times, forecasts, layers

**Afterward you can:** see where transit demand is and where no transit reaches it, score each transit route by how well it connects that demand, get travel times between places or across a region, use a population forecast, color and filter shapes from a GeoPackage, add places from a map, and add an agency's timetable without looking for the file.

**Status:** building since 2026-12-23. The lead decided G4a and G5 that day and asked for the phase to be merged once every check passes.

## What the lead decided

| Question | Answer |
|---|---|
| What the old Corridor scores are for | Applied transit propensity: how the service as it is meets likely demand. Renamed **Route scores** |
| How a transit route is scored | How many likely riders and destinations it connects, there and back, averaged over the day. Demand, frequency, hours, both ways and directness stand beside it |
| Comparing corridors apart from their timetables | A switch: as scheduled, or the same frequency, hours and speed for all. Lines without a schedule are scored only that way |
| Which demand score (G5) | Residents per acre, adjusted for how much each group rides, plus twice the jobs |
| Census areas or hexagons (G5) | Hexagons, filled from census blocks |
| Census figures, Travel times, timetables from a catalog (G4a) | All three |

## Choices

### Demand
1. **Demand per acre** is residents, adjusted by how many vehicles are at home, plus two for each job. The adjustment is each group's share of commutes by transit, divided by everyone's, in the counties of the map (table B08141). A household's vehicles are the only group used, because the others overlap with it.
2. **A ratio is pulled toward 1** by its margin of error: by the square of its distance from 1, over that plus its variance. Where nobody rides, there is no adjustment.
3. **Classes are fixed** at 5, 10, 20 and 40 per acre, so two maps mean the same.
4. **Hexagons** of 0.3 square miles lie on a fixed grid. Each block's people and jobs go to the hexagon that holds its inside point. A block's share of its census area's residents today is its share in 2020. Hexagons without anybody are not drawn.
5. **Supported frequency** takes homes per acre (3, 6 and 12) or jobs per acre (4, 8 and 13), whichever is better, for a trip every 60, 30 and 15 minutes. These are the limits of Rhode Island's transit agency, as compared with others in [another agency's 2025 standards](https://www.cdta.org/sites/default/files/CDTA%20TDP%202025%20Standards.pdf) (Table 1). The first pair is also that of the Transit Capacity and Quality of Service Manual, 3rd edition.
6. **Not near transit** counts only the blocks that a transit route does not reach, by Coverage's own distances.

### Route scores
7. **Places** are stops within 0.13 miles of each other, so the two sides of a street are one. Each block near the transit route belongs to its closest place.
8. **Between two places**, at every moment from 5 AM to midnight: the wait for the next trip and the ride, riding on through the end of the line if that is how it gets there. Moments when walking is quicker, or nothing runs, count as nothing. Every minute takes 5% off (half is left after 14 minutes).
9. **There and back:** the two directions are multiplied and the square root taken, so a one-way loop pays for its way around.
10. **The score** is the demand that the average likely rider can get to, by 8 and 9. Riders are the adjusted residents near the transit route; what they can get to is the demand score. It does not depend on which other transit routes are chosen.
11. **Transfers are left out.** A shuttle that only feeds another transit route scores low.

### The rest is described where it is built
Travel times, forecasts, layers, places and the catalog follow below as they are finished.

## The evidence for the route score

Compared for 59 bus routes of one large agency, whose average weekday boardings and timetable are public (Utah Transit Authority, fall 2026). The figures are how closely the order by each measure follows the order by riders: 1 is the same order, 0 is none.

| Measure | Riders | Riders per hour of service | Riders per trip |
|---|---|---|---|
| 2.x's corridor score: average of nine ranked factors within half a mile | 0.47 | 0.52 | 0.45 |
| Demand near the transit route, per mile | 0.65 | 0.54 | 0.47 |
| **Route score, as scheduled** | **0.86** | **0.56** | **0.63** |
| Route score, same service for all | 0.67 | 0.43 | 0.60 |

A made-up one-way loop of 3.4 miles around downtown is first of 60 by 2.x's method and 41st by this one. Half a minute more or less in how quickly time discounts a trip changes little: 0.88 at 3% and 0.87 at 8% a minute.

What this does not show: one agency is not every agency, and agencies put more service where the riders already are, which flatters any score that looks at service.
