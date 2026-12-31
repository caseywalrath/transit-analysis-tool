# Status

This page lists what is unfinished, waiting or untested in version 3. It was last checked on December 28, 2026.

Everything that was planned has been built, from phase 0 to phase 12. The [archive](archive/README.md) describes each phase. The version number is `3.0.0`. Version 3 is at the main address, and version 2 is at `/v2/`.

## Left to do for the move

The [plan](plans/switch-to-main-address.md) has the details.

- Make the `v3.0.0` release on GitHub.
- Change the address that the costing tool opens. Until then, its links go through the old address and still work.

## Waiting for the lead's test

**Area Profile over time** is published. The jobs of earlier years come from the workflow “Update jobs data”. If its files are missing, the app shows a warning in place of jobs by year.

**Commute Flows** is published. Its data comes from the workflow “Update jobs data”, which runs once a year, when its tool changes on `main`, and when someone starts it.

The [second set of app issues](plans/issues-2.md) is published. It changes how analyses open, transfers in Stop Analysis, arrows in Commute Flows, microtransit zones, trips in a Travelshed and corridors in Service Levels.

The [third set of app issues](plans/issues-3.md) is published. It joins Travelshed with Travel Times and ADA Service Area with Paratransit, and changes Commute Flows, the area of Market Analysis, and the controls of most panels.

The [fourth set of app issues](plans/issues-4.md) is published. It adds **Segments** to Market Analysis, trips between areas to Travel Times, and copies of GTFS layers.

**Ratings in Market Analysis** are published. Density is rated High to Very low with residents and jobs together, and can be tuned to a network ([decisions](decisions.md#ratings-of-supported-service)).

**Routes and segments in one view** of Market Analysis is published. A panel explains each rating and compares it with the network ([decisions](decisions.md#routes-and-segments-in-one-view)).

**Service Levels and Market Analysis** in place of four analyses is published. Service Levels takes in Transit Coverage, and Market Analysis takes in Route Access ([decisions](decisions.md#two-analyses-in-place-of-four)). Frequencies of transit routes in tables changed, because every analysis now uses one rule.

The **Demand Response** analyses are published. **Paratransit**, **Microtransit** and **Commingling** need a test with an agency whose trips, hours, cost and zones are known. The [plan](archive/12-demand-response.md) is in the archive.

## FTA Small Starts

This analysis is waiting for FTA's final guidance (decision L6).

FTA proposed new Capital Investment Grants guidance on October 1, 2026 ([notice 2026-20179](https://www.govinfo.gov/content/pkg/FR-2026-10-01/pdf/2026-20179.pdf)). It would use one cost-effectiveness measure for all types of project. It would also change how land use is scored. The guidance was not final on December 23, 2026. Check the [program's page](https://www.transit.dot.gov/CIG) before starting any work.

Area Profile already has the station-area figures that this analysis would need.

## Not tested

| What | Details |
|---|---|
| Safari and Firefox | The automatic tests only use Chromium. The link with the costing tool needs the most attention |
| A real dark base map with every palette | The palettes for dark maps were checked by calculation and with plain gray tiles |
| Real printers | The PDFs were made in the test browser |
| A real tablet | Drawing and turning the map with two fingers were only tried on a simulated tablet |
| Version 2 session files from real work | The sample files were made for testing |
| A real forecast file from a regional agency | The tests use made-up zones |
| The trip to a place, transfers and corridors on feeds other than Denver's | |
| Segments, trips between areas and copies of a layer on feeds other than UTA's | |
| Trips between many large areas | Three areas to three places took about 24 seconds with UTA's feed, download included |
| GTFS feeds larger than 25 MB | |
| A linked project that stays open in both tools for a long time, in two tabs | |

Nothing checks the outside data sources on a schedule. If a source changes, the first sign will be a warning in the app.

## Known limits of the methods

- **Boarding counts.** A column called Riders can still contain an unlabeled monthly total. Check its units even if the route falls below the [bus warning threshold](methods/ridership-validation.md#bus-count-warning). A feed that uses the same route number for multiple agencies may need unique route IDs in the count file. See [how the app matches and combines counts](methods/ridership.md#boardings-from-a-file).
- **Microtransit and Commingling.** The [number of simulated days](methods/demand-response-vehicles.md) changes with daily requests. A one-vehicle difference at a threshold can come from the sample alone.
- **Ridership Forecast.** A detour at unchanged speed has no separate effect on through riders. The [one-way comparison](methods/ridership.md#comparing-run-time-and-cost) shows the main pattern only. The estimate for a new route depends too much on its frequency. Do not use it to choose between frequencies. The ridership method [explains why](methods/ridership.md#frequency-of-a-new-transit-route).
- **Service Equity.** The federal rules were last checked on December 24, 2026. Check [where they stand](methods/service-equity.md#where-the-federal-rules-stand) before each release.
- **Market Analysis, Routes.** Residents and jobs reached do not count transfers. A route that feeds a rail line will look weaker than it is. An express can have a high rating, because only the area around its stops counts. Percentiles count a street once for each route on it.
- **Market Analysis, segments.** A rating shows what homes and jobs support, and not riders. A segment near a threshold can change its class with a small change of the shortest segment.
- **Travel Times, Between.** Trips of more than two hours are left out of the times, so they have to be read with the share **With a trip**. Trips always start where people live.
- **Area Profile over time.** The margin of error of a hexagon does not include the error of dividing block groups, so [a single hexagon](methods/change-over-time.md#whether-a-change-is-real) is less certain than it looks. The survey years also need a new price factor when a survey is added.
- **Commute Flows.** It counts workers at the address that the employer reports, so remote workers and headquarters distort it. It is [not meant](methods/commute-flows.md#where-it-stops-being-valid) for pairs of small areas. It plans every transit trip in the morning and [does not count park-and-ride](methods/commute-flows.md#what-to-keep-in-mind).
- **Paratransit.** The app does not know where riders travel. For a smaller service area, only the Low case came close to a [published plan](methods/paratransit.md#comparison-with-other-agencies-plans).
- **Microtransit.** The number of trips is the least certain part, because zones in operation differ by a factor of three. Waits in operation were about 4 minutes longer than simulated ones.
- **Commingling.** We found no zone with published figures for separate and shared operation, so the result as a whole could not be tested.
- **Paratransit, Area.** Section 8.4 of FTA Circular 4710.1 was not read, because FTA's site refused the file.
- **Residents.** The app places residents using the 2020 census. Homes built since then are missing from their census block.

## Risks to keep in mind

| Risk | What limits it |
|---|---|
| Overture may change its street data or stop publishing it | The app can use Overpass instead. Distances to stops are measured in a straight line unless you change this |
| CARTO may limit its free base maps. The [terms](https://www.carto.com/legal/basemap-terms/) allow 1 million map tiles a month for commercial use and 5 million for other use. They were checked on December 24, 2026 | The app uses Esri's gray maps if CARTO refuses the key |
| The jobs data will get old | Method shows the year of the data. A workflow copies new data every January |
| Version 2 counts only half the cost of a two-way line, and it will not be fixed (decision L13) | Use version 3 for costs. In version 2, draw both directions |
| Someone may clear the browser's storage and lose projects | The app shows a "Not saved" warning, and projects can be saved as files |
| One of the two linked tools may be published with a newer format than the other can read | Every shared record has a version number. The tool that reads a new format is published first |

## To add next

**Stop Analysis for one study area.** It still covers the whole network.

**Smaller files and offline use.** Two ideas from the polish pass of December 25, 2026 are not built: splitting the app so that each part loads when it is needed, and opening the app without a connection. Both change how an update reaches users, so they need testing on the published site.

## Ideas for later

These are ideas, not commitments. Ask the project lead before building one.

| Idea | Why it is waiting |
|---|---|
| Compare transit travel time with driving time | This needs driving times that include congestion |
| Set a different hourly rate for each mode | This is probably the next number to make [adjustable](adjusting.md#fixed-and-why) |
| Show ridership by route and hour | Few agencies share these data in the same format |
| Show the share of grocery stores, clinics and schools near transit | You can already add places as layers, so this would add little |
| More uses of commute data | [Travel pattern data](research/travel-patterns.md) has a list, such as an agency's own trip table or a column in **Routes** of Market Analysis |
| Use addresses to place residents in hexagons | This would be more accurate than 2020 census blocks where homes are new. Overture publishes addresses |
| Show on-time performance on route sheets | The app would only copy the figure, not calculate it |
| Show sidewalk gaps along a route | This has been left out so far, but studies often include it |
| Count intersections per square mile | This needs every street in a county |
| Draw a line that follows a path from a GTFS feed | |
| Show every option of a linked project in one table | Both tools compare two options at a time |

## Study area checks

`test/e2e/studyAreas.spec.ts` covers promotion, result duplication, locking, conversion, deletion and undo. It also covers short result names, the comparison table, locked results and the backup offer. It checks network membership and keyboard filters in both themes. Run it alongside `geographicSummary.spec.ts` and `resultPanel.spec.ts` when changing analysis setup or result controls.
