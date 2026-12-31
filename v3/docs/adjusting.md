# Adjusting the analyses

This page lists the numbers behind each analysis. It shows which ones you can change, where to find them, and why some are fixed.

You do not need to change anything to get a first result. Every number starts with a usual value. If your project needs a different value, you can change it later.

The first three sections are for planners. The last two are for developers.

See the [settings guide](settings.html) for the starting values and examples for each category.

## Where to change a number

**Look in Method, at the bottom of any result.** If a value is a link, you can change it. The link opens the right section of Settings. If a value is plain text, it is fixed. Links under Source are different. They open the original data.

**Settings** is the gear icon at the top right. It lists every section. If you see **Reset** next to a section, something in it has been changed from its usual value.

When you change a setting, every result that uses it updates, unless the result is locked. You can undo the change. Slow results wait until you click **Run**.

**Appearance** is separate. It changes the colors, the opacity and how values are grouped into classes. It never changes the numbers in a result.

## Supported service

Market Analysis rates the density of a place, a transit route or a segment as **High**, **Medium**, **Low** or **Very low**. The density is residents plus two for each job, per acre, so homes and jobs count together.

Each rating has two numbers in Settings. **Density per acre** is the least density for the rating. **Every (min)** is the frequency that the rating stands for in your study. High starts at 15 minutes, Medium at 30 and Low at 60. Very low is for everything below Low, where on-demand service or none may fit better. You can change both numbers. A High place in one region may stand for a train every 15 minutes, and in another for a bus every 10.

The minutes matter in two places. **Underserved** compares them with the service that runs, and **Tune to network** uses them to find the routes for each rating. They do not change a rating by themselves.

If a density is not above the one after it, that rating can never come up. The section then says so, for example **High must exceed Medium**.

## Published densities to start from

**Values from**, at the top of Supported service, replaces all six numbers with those of a published source. The numbers stay editable, and the field then says **Your own**. Changing them updates every result that uses them.

| Values from | High, every 15 min | Medium, every 30 min | Low, every 60 min |
|---|---|---|---|
| [Rhode Island standards](https://www.cdta.org/sites/default/files/CDTA%20TDP%202025%20Standards.pdf), the usual one | 26 | 13 | 6.5 |
| [Rhode Island market review](https://www.ripta.com/wp-content/uploads/2020/12/ripta_market_review_v7.pdf) | 31 | 15.5 | 8 |
| [Fort Worth market study](https://www.fortworthtexas.gov/files/assets/public/tpw/documents/tmfw-3-market.pdf) | 30 | 15 | 10 |

The sources do not publish these numbers in this form. Each one gives a density for homes or residents and another one for jobs. For example, the Rhode Island standards ask for 12 households or 13 jobs per acre for service every 15 minutes. We count 2.2 residents to a household and two for each job, which gives 26.4 and 26, and use the lower one. A place that had enough of either then keeps its rating.

Adding the two is our own reading. The Fort Worth study says that residents and jobs “or a combination thereof” can support service, but no source gives a formula. None of these densities was measured in your area. Check the original document before you quote one, and say that the numbers were combined.

## Densities from your own network

**Tune to network** takes the densities from the transit routes in the project. It runs only when you click it. With an existing and a proposed network there is a button for each, and the existing one is usually the right choice.

1. It reads every route of the network at midday on a weekday, wherever the study area is.
2. It sorts the routes by the minutes of the ratings. With the usual minutes, a route that runs up to about every 17 minutes belongs to High, up to about every 35 to Medium, and up to about every 69 to Low.
3. For each rating it takes the density that three in four of its routes reach. The densities are those around the stops of the whole route.

Routes with 15% or more of their length far from any stop are left out, because the density near a few stops says little about an express route. **Values from** then says **Tuned to** and the name of the feed. **Reset** brings the usual numbers back.

If fewer than five routes run at the frequency of a rating, it keeps the density of the Rhode Island standards, and the section says so. This can put the densities out of order. You then have to type one yourself.

Tuned densities describe what an agency runs today and not what it should run. If its frequent routes are in the wrong places, the densities follow them. They answer a different question from the published ones: how a place compares with those that already have the service.

## What can be changed now

This table shows what you can change for each analysis. Inputs are in the result panel. Settings apply to the whole project.

For Ridership Forecast, the [agency and reporting period](methods/ridership.md#boardings-from-a-file) apply only to the file being imported. The project keeps the resulting counts. To use another period, import the file again. The [bus count warning](methods/ridership.md#very-high-riders-per-revenue-hour) has a fixed threshold. It does not change the forecast.

[One-way run time](methods/ridership.md#comparing-run-time-and-cost) uses the timetable or the drawn pattern's Run time or speed. Cost per added rider uses the same weekday costs and typical riders as the forecast. Neither needs a separate setting.

| Analysis | Inputs, in the result | Sections of Settings that it uses |
|---|---|---|
| Area Profile | Places, transit routes, distance, stops or the whole line, how the map is divided, future year, latest or over time | Buffers, Walking, Census data |
| Service Levels, People | Transit routes, network, area, measure, target, day, time, distances, future year | Buffers, Walking, Service bands, Census data |
| Travel Times | Location, between or jobs, places at both ends, direction, area within a time or minutes, up to three times or a time limit, on foot, by transit or both, area, how the map is divided, transit routes, network, day, time of leaving or arriving, future year | Walking, Transit trip assumptions, Census data |
| Market Analysis, Places | The entire project or the places it is around, distance in a straight line or walk along streets, whether each place is an area of its own, how the map is divided (hexagons of 96, 192 or 320 acres, block groups, tracts or polygons), what to leave out, frequency that counts, day, time, future year, figure and colors. | Buffers, Walking, Service bands, Census data, Supported service |
| Market Analysis, Routes | Transit routes, network, lines, segments or whole routes, shortest segment, longest one-seat trip, day, time, future year | Buffers, Walking, Service bands, Census data, Supported service, Cost |
| Commute Flows | Into, out of or between, locations, all commutes or those with or without a transit trip, number of arrows, all pay or up to $1,250 a month. For commutes by transit trip: transit routes, network, time limit, day, time of leaving | Walking, Transit trip assumptions, Census data |
| Service Levels, Streets and Corridors | Transit routes, network, area or corridors, measure, target, day, time, street names | Service bands, Cost |
| Operating Cost | Transit routes, network; a rate of its own on any transit route | Service bands, Cost |
| Stop Analysis | Transit routes, stops, stops or transfers, day, distance that makes two stops one, distance that is far apart, how close the stops of a transfer place are, figure on the map | Walking, Transit trip assumptions, Service bands |
| Ridership Forecast | Transit routes, similar transit routes to leave out, future year | Buffers, Walking, Service bands, Census data, Ridership elasticity, Cost |
| Paratransit | What it shows, transit routes and which are exempt, network, distance, distance to compare with, basis, size of the gaps that are filled, area, out-of-service gap, growth per year, year, whether current riders are kept, who the map is about, future year | Service bands, Census data, Paratransit, Paratransit demand |
| Microtransit | Zones and future year. Hours for each type of day, target wait or number of vehicles, where trips go, hubs or set points, trips per 1,000 people for those, whether rides are shared, rate per hour and minimum vehicles in service are in the details of each microtransit zone, or in the result for other polygons | Census data, Cost, Microtransit demand, Demand-response vehicles |
| Paratransit, Commingling | Zone, weekday ADA trips in the zone and future year. The service of the zone is set as for Microtransit | Service bands, Census data, Cost, Paratransit, Microtransit demand, Demand-response vehicles, Commingling |
| Service Equity | Transit routes, network, how the map is divided, future year | Buffers, Walking, Service bands, Census data, Cost, Service equity, Major changes |

The Walking settings apply whenever a distance is measured along streets.

Settings has one more section, Standards. It applies to the table of transit routes.

These are the assumptions behind the methods, with their usual values:

| Section | Number | Usual value | Source |
|---|---|---|---|
| Transit trip assumptions | Walk to a stop | 0.5 mi. In Travel Times, this applies at the location. For minutes and for trips between places, it applies at both ends | Version 2 |
| | Walk from a stop | 0.25 mi. In Travel Times, this applies to the area within a time, at the end away from the location, and to Jobs | Version 2 |
| | Longest first wait | 10 min of the wait before the first ride count in the travel time. An empty field counts the whole wait. This applies to Travel Times and to transit trips in Commute Flows | [Transit trip assumptions](analyses.md#transit-trip-assumptions) |
| | Walk to transfer | 0.25 mi. It also says how near another transit route has to stop to count in Stop Analysis and on route sheets | Version 2 |
| | Transfer time | 2 min, or the walking time if that is longer. This applies to Travel Times, to transit trips in Commute Flows, and to Stop Analysis | Version 2 uses it for stops. The project lead chose it for all trips |
| | Transfers | 2 | Version 2 |
| Supported service | High, Medium, Low | At least 26, 13 and 6.5 residents and jobs per acre, a job counting as two residents. They stand for a trip every 15, 30 and 60 min | [Published densities](#published-densities-to-start-from) |
| Ridership elasticity | Trips | 0.65 (0.3 to 1) | [Ridership Forecast](methods/ridership.md) |
| | Demand nearby | 0.65 (0.3 to 1) | [Ridership Forecast](methods/ridership.md) |
| | Minutes per mile | −0.4 (−0.2 to −0.6) | [Ridership Forecast](methods/ridership.md) |
| Paratransit demand | Response to new area | 0.5 (0.1 to 1) | [Paratransit](methods/paratransit.md#the-three-cases) |
| | Productivity by area | −0.2 (−0.1 to −0.3) | [Paratransit](methods/paratransit.md#the-three-cases) |
| Microtransit demand | Trips per 1,000 residents and jobs | 2 (1 to 3) | [Microtransit](methods/microtransit.md#where-the-starting-numbers-come-from) |
| | Saturday trips, of a weekday | 60% | [Microtransit](methods/microtransit.md#where-the-starting-numbers-come-from) |
| | Sunday trips, of a weekday | 50% | [Microtransit](methods/microtransit.md#where-the-starting-numbers-come-from) |
| | Trip ends at the hub, where trips go anywhere | 15% | Our judgment |
| Demand-response vehicles | Driving speed | 22 mph | [Demand-response vehicles](methods/demand-response-vehicles.md#how-the-simulation-works) |
| | Seats | 6 | [Demand-response vehicles](methods/demand-response-vehicles.md#how-the-simulation-works) |
| | Trips served | 95% | [Demand-response vehicles](methods/demand-response-vehicles.md#how-the-simulation-works) |
| | Boarding time | 1 min, to get on and to get off | [Demand-response vehicles](methods/demand-response-vehicles.md#how-the-simulation-works) |
| | Longest ride, times direct | 1.5 | [Demand-response vehicles](methods/demand-response-vehicles.md#how-the-simulation-works) |
| | Longest ride, added time | 5 min | [Demand-response vehicles](methods/demand-response-vehicles.md#how-the-simulation-works) |
| | Vehicle allowance | 1.33 | [Vehicles needed](methods/demand-response-vehicles.md#vehicles-in-service-and-vehicles-needed) |
| Commingling | Paratransit hours saved | 75% (50% to 100%) | Our judgment. [No value is published](methods/commingling.md#cost) |
| | Average ADA trip | 7.5 mi by street | [Commingling](methods/commingling.md#ada-trips-inside-the-zone) |
| | ADA pickup window | 30 min | [Commingling](methods/commingling.md#vehicles) |
| | ADA boarding time | 4 min, to get on and to get off | [Commingling](methods/commingling.md#vehicles) |
| | ADA ride, times direct | 1.5 | [Commingling](methods/commingling.md#vehicles) |
| | ADA ride, added time | 15 min | [Commingling](methods/commingling.md#vehicles) |

When Ridership adds up several routes, it uses a narrower range for the elasticities. Each end of the range moves closer to the middle, to three sevenths of its usual distance. With the usual values, 0.3 to 1.0 becomes 0.5 to 0.8, which is the published range. If you change the elasticities, the narrower range changes with them.

## Fixed, and why

These numbers cannot be changed in the app. A developer can make one adjustable if a real project needs it. If the last column says "Ask first," the project lead chose the value and has to approve a change.

| What | Value | Why it is fixed | In the code |
|---|---|---|---|
| How much a job counts toward demand, compared with a resident | 2 | Ask first (decision G5). With one fixed value, demand means the same thing in every region | `PER_JOB` in `engines/demand.ts` |
| The service that **Routes** in Market Analysis assumes for every route | Every 15 min, at 12 mph | Ask first (phase 8a). This view is about where a route goes, not how often it runs. A fixed value also lets you compare projects | `EVEN` in `engines/connections.ts` |
| Similar routes used for a new route | 3 to 8 | This was tested on real counts. You can leave out any route by hand | `PEERS`, `FEWEST` in `engines/ridership.ts` |
| Ridership range for a new route | At least half to twice the middle estimate | Ask first. This was tested on routes that were really launched. A narrower range was wrong half the time | `LAUNCH` in `engines/ridership.ts` |
| Classes of frequency | 10, 15, 30, 60 min | Every map and chart uses the same classes. About ten places in the code depend on them | `EDGES` in `engines/frequency.ts` |
| Ratings of supported service | High, Medium, Low, Very low | You can change the density and the minutes of each, but not how many there are | `RATINGS` in `engines/demand.ts` |
| Share of routes that reach a tuned density | Three in four | This is our judgment. A lower share would let a few dense routes set the number | `BELOW` in `engines/tuning.ts` |
| Fewest routes for a tuned density | 5 | This is our judgment. With fewer, one route decides | `FEW_RUNNING` in `engines/tuning.ts` |
| How much a class break can be rounded | 5% of the variance | You can type your own class breaks. The method and number of classes are in Look | `ROUND_LOSS` in `engines/classBreaks.ts` |
| When an analysis waits for Run | 5 seconds | After about this long, most people would rather finish choosing first | `WAIT_MS` in `src/results.ts` |
| When a map of hexagons waits for Run | More than 10,000 in its area | The app then offers the next size of hexagon that is below this. It stops waiting once the analysis has turned out to be quick | `MANY` in `src/project/geography.ts` |
| Memory for feeds, jobs files and census tables that stay open | 500 MB with 8 GB of memory or more, 250 MB with 4 GB, 120 MB with less, 300 MB if the browser does not say | A browser stops a tab that takes too much. These numbers are our own choice and were not tested on small devices | `roomFor` in `src/data/shelf.ts` |
| Travel time | Median for the period | The app also calculates the best and worst times. Showing them would be a small change | `engines/raptor.ts` |
| Longest trip | 2 hours | Trips between areas that take longer are left out of the times, and **With a trip** shows the share of the others | `LONGEST` in `data/times.ts` |
| Starting points of an area in **Between** | 60 at most | More would take longer to calculate and hardly change the median. Nearby census blocks are put together until there are 60 or fewer | `MOST_STARTS` in `engines/journeys.ts` |
| Fewest routes for percentiles in **Routes** | 10 | With fewer, one route more or less moves a percentile by more than ten. This is our judgment | `FEWEST_RANKED` in `engines/ranks.ts` |
| Shortest piece of a segment | Half a mile | A shorter piece has too few census blocks. The shortest segment itself can be changed in the result | `PIECE_FT` in `engines/segments.ts` |
| Part of a route without stops in its segments | More than 2 miles between stops | A longer gap is usually a freeway. This is our judgment | `GAP_FT` in `engines/segments.ts` |
| Walking distance to a stop, where it is estimated | 1.3 times the straight line | The same value is used for every estimated walk | `DETOUR` in `engines/paths.ts` |
| Shape of a walking area | Grid size, holes, distance from streets | This matches version 2 | `engines/walkShape.ts` |
| How close two routes must be to count as on the same street | 90 ft | This is about the width of a street | `BESIDE_FT` in `engines/sharedStreets.ts` |
| Longest wait that still counts as layover | 60 min | This matches version 2. After a longer wait, the bus counts as out of service. This affects hours, cost and the number of vehicles | `maxBlockGapMin` in `engines/gtfs/service.ts` |
| Distance of an ADA corridor | ¾ mile. You can raise it to 1½ miles | The rule sets both numbers ([49 CFR 37.131](https://www.ecfr.gov/current/title-49/section-37.131)). It is an input of the result | `USUAL_ADA`, `MOST_ADA_MILES` in `engines/serviceHours.ts` |
| Gaps between ADA corridors that are filled | 1 square mile or less | The rule asks to serve small surrounded areas, without a size. The project lead chose 1 square mile (decision D4). It is an input of the result | `USUAL_ADA` in `engines/serviceHours.ts` |
| Out-of-service gap | 120 min | Between two trips, a transit route with no trip for longer than this is out of service, as commuter routes are at midday. It does not apply after the last trip. No rule sets a number. It is an input of the result | `USUAL_ADA` in `engines/serviceHours.ts` |
| Distance of a paratransit scenario | Up to 3 miles | Some agencies serve more than the rule asks. This is the longest distance in the [Buffalo study](methods/paratransit.md#check-against-a-published-study). It is an input of the result | `MOST_PARATRANSIT_MILES` in `src/project/paratransit.ts` |
| National figures for paratransit | 1.9 trips per revenue hour, $115 per revenue hour, 1,921 revenue hours per vehicle | They are medians for 2025. They only stand in for figures that you have not typed in Settings | `NATIONAL` in `engines/paratransit.ts` |
| Longest wait for an on-demand vehicle | 1⅔ times the target wait, and at least 25 min | The simulation was compared with zones in operation with this rule. You choose the target wait in the result. With a number of vehicles that you set, it is 25 min | `longestWaitOf` in `engines/dispatch.ts` |
| Trips of on-demand service by hour | More in the afternoon, fewest in the evening | This is our judgment of a usual weekday. No source gave a profile for many zones | `BY_HOUR` in `engines/dispatch.ts` |
| Most vehicles of an on-demand zone | 60 in service | The comparison with zones in operation goes up to 13. A larger zone would also take long to calculate | `MOST_VEHICLES` in `engines/dispatch.ts` |
| ADA trips on a weekend | 42% of a weekday on Saturday, 30% on Sunday | They are national medians for 2025. They turn trips per year into trips per weekday | `ADA_DAYS` in `engines/commingling.ts` |
| Hours of an ADA paratransit day | 6 AM to 9 PM | This is our judgment. It decides how many ADA trips fall within the hours of a zone | `ADA_DAY` in `engines/commingling.ts` |
| How far a hub or set point can be from its zone | 1 mile | This is our judgment. It lets a zone serve a station just past its edge | `PLACE_MI` in `engines/microtransit.ts` |
| Walk to a set point | ¼ mile in a straight line | This is the usual planning distance for a bus stop | `POINT_WALK_MI` in `engines/microtransit.ts` |
| Zone that counts as large | Over 15 square miles | Smaller zones [tended to carry more riders per hour](methods/microtransit.md#where-it-stops-being-valid). The result has a warning and still an estimate | `LARGE_SQ_MI` in `engines/microtransit.ts` |
| Walk that needs no transit in Connections | 20 min for the whole way | This is our judgment. It is a mile at 3 mph | `WALKED_MIN` in `engines/connected.ts` |
| Lines on the map of Commute Flows | 30 at most, from pairs with 100 jobs or more | The 100 jobs are decision D2 of the [plan](plans/commute-flows.md#decisions-for-the-lead). More lines would hide each other | `src/project/flows.ts` |
| Area around the network in Commute Flows | 1 mile past the outermost stops and lines | It is a start for the shape, which you can edit | `AROUND_MI` in `ui/results/PolygonField.tsx` |
| Smallest number of jobs that Commute Flows shows | 50. Others have two digits | Ask first (decision D2 of the [plan](plans/commute-flows.md#decisions-for-the-lead)). The Census Bureau changes small numbers to protect people | `FEWEST` in `engines/flows.ts` |
| Periods of Area Profile over time | Three surveys that end five years apart, from 2009–13 at the earliest | [Surveys that share a year](methods/change-over-time.md#which-years-are-compared) cannot be compared | `SPAN`, `FIRST_YEAR`, `MOST_PERIODS` in `engines/overTime.ts` |
| Hexagons of Area Profile over time | 0.3 square miles, or 1 square mile where the area is larger than 800 | It keeps the map of a region quick | `cellFor` in `engines/overTime.ts` |
| A small change on the map over time | Less than a fifth of a large one | This is our judgment. A large change is a round number near the middle of the clear changes | `changeSteps` in `engines/overTime.ts` |
| Weekday peaks of the Paratransit area | The parts of the day that contain 7:30 AM and 4:30 PM | You can change the parts of the day in Settings | `PEAK_TIMES` in `src/analyses/index.ts` |
| Peak only | Up to 60 min before or after a peak | A trip that starts in a peak often ends after it | `PEAK_SLACK_MIN` in `engines/serviceHours.ts` |
| Detail of an ADA corridor | 25 ft along the path, 10 ft at the edge | This is far less than the width of a corridor, and it makes the calculation faster | `PATH_FT`, `EDGE_FT` in `engines/serviceArea.ts` |
| Detail of the area at a time of day | 30 ft at the edge, on the map and in exports | The figures use the exact area. The simpler shape keeps the map smooth while you drag the timeline | `DRAWN_FT` in `src/data/adaArea.ts` |
| Longest wait for a transfer in Stop Analysis | 2 hours | This is our judgment | `engines/gtfs/waits.ts` |
| Crossing without transfer in Stop Analysis | No transfer within half a mile, and an angle of 30 degrees or more | This is our judgment | `engines/transferPlaces.ts` |

Two of these are the most likely to become adjustable. One is a separate hourly rate for each mode. Today, timetable routes share one rate, and drawn routes can each have their own. The other is the classes of frequency.

## Choosing where a number belongs

This section is for developers. Ask these questions in order. The first "yes" gives the answer.

| Question | Type | Where people find it | In the code |
|---|---|---|---|
| Would someone want two results that differ only in this number? | **Input** | In the result, under Inputs | `result.inputs`, `src/ui/results/inputs.tsx` |
| Is it a fact or policy of the agency or project? | **Setting** | In Settings, with links from the results that use it | `study`, a section in `src/ui/details/`, `src/project/settings.ts` |
| Is it an assumption of the method that an experienced planner might change? | **Assumption** | In Settings, and in Method for the results that use it | One entry in `src/project/assumptions.ts` |
| None of these | **Fixed** | In Method, if it helps to explain the result | A named constant next to the calculation, and a row in the table [above](#fixed-and-why) |

An input can start from a setting. The distances in Coverage work this way. The result saves its own value only after someone changes it there.

Every number that affects a result must be visible, either in its inputs or in its Method. `test/adjusting.test.ts` checks this page against what each analysis really uses.

## How to add one

This section is for developers.

### An assumption

1. In the engine, make the number a parameter. Keep the usual value beside it as an exported constant with its source.
2. In `src/project/assumptions.ts`, add the entry (usual, smallest, largest, step, unit) and put its id in a row of a group. A new group also names the analyses that go by it in `in` (`also` on a row is for one more analysis), needs an entry in `SettingsId` and `SETTINGS` (`src/project/settings.ts`), one line in `SettingsPanel.tsx`, and its words in `IN_WORDS` (`AssumptionSection.tsx`).
3. Pass it to the calculation. If the worker needs it, put it in the question in `src/analyses/index.ts`: a result whose question changes refreshes by itself. If the page works it out, as in `src/ridership.ts`, read it there.
4. Add it to the table above, with its source, and say in `CHANGELOG.md` what can be changed.

Settings, Method, Reset, undo, saving and the limits of the field follow from the entry. The file version stays the same: only numbers that are not usual are saved, and older projects have none. The tests fail if the number changes nothing, if it changes a result that does not name it, or if this file leaves it out.

### A setting

1. Add it to `Study` in `src/project/types.ts` and to `defaultStudy()`. Make it optional, with its usual value in one function as `policyOf` does, or raise the file version and add a migration in `src/project/open.ts`.
2. Add a field to its section. A new section needs an entry in `SETTINGS` with what Reset puts back. Then add the field to `src/ui/search/settings.ts`, so that Search finds it. A browser test compares the two.
3. Read it in `ask` of each analysis that uses it, and link to it with `SettingsRow` from Inputs or Method.

### An input

Add an optional field to the result's inputs in `types.ts`, a field in `inputs.tsx`, read it in `ask`, and put it in words for printed pages in `src/ui/print/said.ts`, which no test checks. Leave it out of the saved result until someone sets it, so that it follows the project.

### Before adding any of them

- Is there a better default? If everyone has to change a number, the default is wrong.
- Does the control need an explanation? If so, give it a better name or a better place ([design](design.md#what-may-appear-on-screen)).
- Do existing results stay the same? A new control must not change any result until someone uses it.
