# Analyses

What each analysis counts, by which rules, and where that is in the code. Read the [shared rules](#shared-rules) and the one section you need. Inputs and settings of each are in [Adjusting the analyses](adjusting.md#what-can-be-changed-now), and are not repeated here.

| Population and Equity | Access | Market and Ridership | Operations | Demand Response |
|---|---|---|---|---|
| [Area Profile](#area-profile) | [Service Levels](#service-levels) | [Market Analysis](#market-analysis) | [Operating Cost](#operating-cost) | [Paratransit](#paratransit) |
| [Service Equity](#service-equity) | [Travel Times](#travel-times) | [Commute Flows](#commute-flows) | [Stop Analysis](#stop-analysis) | [Microtransit](#microtransit) |
| | | [Ridership Forecast](#ridership-forecast) | | |

For every analysis, the question it asks is in `src/analyses/index.ts`, the colors and classes in `src/analyses/looks.ts`, its panel and table in `src/ui/results/`. The files below are what is special to it.

## Shared rules

### Near

`src/project/around.ts`, `src/engines/near.ts`, `src/data/near.ts`

- **To start with:** bus stops ¼ mile, rail stops and other points ½ mile, in a straight line (L12). A stop that both serve counts as rail.
- **Along streets** takes a distance or a time. The area is a contour of walking distance, with walk links and closed streets. Waiting at crossings counts only when walking is timed.
- **No street nearby:** the straight line is used, and the result says so. Streets that could not be downloaded leave the area out.
- **More than 500 map squares** of 0.05 degrees is too large.

### People and jobs

`src/engines/people.ts`, `src/engines/apportion.ts`, `src/data/living.ts`, `src/data/census.ts`, `src/data/jobs.ts`

- **Residents** come from the five-year survey by block group, shared out by where people lived in 2020, block by block. **Land area** and **Entire area** are choices under **Apportion by** in Settings, Census data.
- **Households** and what the survey counts by household, such as vehicles, income and tenure, are shared out by the 2020 housing units of each block. A dormitory has residents but no homes. Version 2 shares them out by residents, so its counts differ slightly.
- **People in poverty** are a part of all residents in every analysis, although the survey rates poverty for fewer people.
- **Only counts are scaled.** Percentages and densities are those of the whole census area.
- **Jobs** are counted by whole block, where the block's inside point is.
- **Margins of error** are at 90% confidence: the root of the summed squares, each by the area's share, with only the largest of those for areas where nobody lives.
- **Reliability** goes by the coefficient of variation, which is the standard error divided by the figure. The standard error is the margin divided by 1.645. Up to 12% is high, up to 40% is medium, and more is low. These are the limits that [Esri uses](https://www.esri.com/news/arcuser/0611/enhanced-american-community-survey-data.html) for the same survey. Medium and low figures are amber in the panel and the table (`src/engines/reliability.ts`).
- **A middle value,** such as income, comes from all households inside and is never averaged.
- **What the survey gives by tract only,** such as disability, goes to block groups by the tract's rate.
- **A figure that could not be downloaded is left out,** with a warning. It is never zero, and never part of a total.

### Demand per acre

`src/engines/demand.ts`. Decided at G5. Used by Market Analysis and Ridership Forecast.

- Residents, adjusted for vehicles at home, plus two for each job. The adjustment for homes with none, one or more vehicles is their share of commutes by transit over everyone's, in the same metropolitan region.
- A ratio with a wide margin of error is pulled toward 1. Where nobody rides, there is no adjustment.
- No weights to set, and classes that mean the same everywhere (5, 10, 20 and 40 per acre).
- **Supported service** rates the same sum without the adjustment for vehicles: residents plus two for each job, per acre. It is High, Medium, Low or Very low. The [densities](adjusting.md#published-densities-to-start-from) start from those of Rhode Island's transit agency and can be [tuned to a network](adjusting.md#densities-from-your-own-network).
- Until version 24 of the project files, homes or jobs alone had to reach a density. Corridors with some of both then came out too low. With 3 households and 7 jobs per acre, for example, neither was enough for service every 30 minutes.
- The adjustment for vehicles is left out. In a test with the public boardings of one large network, it did not match ridership better, and the published densities do not have it.
- The rating explains only part of ridership. In the same test, the rank correlation between density and boardings per hour was about 0.4. Speed, connections, destinations and schedules matter as well.

### Future years

`src/engines/forecast.ts`, `src/data/forecast.ts`, `src/project/forecast.ts`

- A new polygon layer can supply a forecast from named changes or totals with a base year. Future totals alone require a manual mapping. A measure without its own base contributes no change in Totals mode.
- Each zone's **change** is shared among its census blocks by who is there today, evenly where nobody is. Never by land area. No block goes below zero, and the zone's total change is kept. A loss larger than everyone there is named in Sources.
- Household size and shares stay as they are today. Margins of error are not shown.
- The year is part of the result's name.

### Transit routes, drawn or in a feed

`src/project/routes.ts`, `src/data/transit.ts`, `src/engines/gtfs/`, `src/engines/schedule.ts`

- Both become trips and are treated the same from there on, so a copy gives the same answers as its original.
- **A day** stands for each type of day: the busiest weekday, Saturday and Sunday of a feed, which can be changed for each feed.
- **Edit a copy** has exactly as many trips as the original and takes its place in the proposed network.
- **Where a feed allows no boarding or alighting,** as at an operator relief point, a layover or on part of an express route, the analyses follow it. They read `pickup_type` and `drop_off_type` for each trip at each stop. A value of 1 means that riders cannot get on or off. Values of 2 and 3, where riders phone the agency or ask the driver, are no restriction.
  - A stop where a trip allows neither is no stop of that trip. If no trip serves it, it is not on the map, in stop counts and spacing, or in access areas. The vehicle still passes it, so times, revenue hours and distances stay the same, and the timetable of the transit route still shows it.
  - Where riders can only get off, a trip does not count as a departure or toward the frequency at that stop. The area around the stop still counts as near transit. In **People** of Service Levels at a chosen time of day it does not, because nothing can be boarded there.
  - The last stop of a trip is as it was, since many agencies mark it and others do not.
  - **Routes** in Market Analysis leaves out stops that no rider can use, but it does not tell boarding from alighting.
- **Times in a feed** may be missing, unreadable, backward or impossibly fast. The feed's details say so.

### Frequency of a transit route

`src/engines/often.ts`, `src/engines/frequency.ts`

- Measured at the stops: patterns that share a stop count together, and trips at the same minute once. A transit route has the frequency of its best served stops.
- **Best frequency of day** is the best part of the day that lasts an hour or more with at least three trips.
- **At a time of day** it is the usual time between trips, or twice the average wait where they come in bunches or stop early.
- Five classes everywhere: every 10 minutes or better, 15, 30, 60, less often.
- **Several transit routes** at a stop count together when they leave it within 45 degrees of each other.

### Existing, Proposed and Compare

`src/project/network.ts`, `src/engines/routePairs.ts`, `src/project/changes.ts`

| Transit route | Starts as |
|---|---|
| In a feed | Both |
| In a feed, once a copy replaces it | Existing |
| A copy, or a new one | Proposed |

- **Network** joins the inputs once the two differ. It starts as Proposed. Hidden transit routes stay in.
- **Compare** shows existing, proposed and change side by side. The map has what is gained and lost, with what stays in gray.
- Transit routes are paired by what they replace, then by number, then by name. A pair can be changed in the table.

### Transit trip assumptions

`src/engines/raptor.ts`, `src/engines/trips.ts`. Used by Travel Times, and by Commute Flows for commutes with and without a transit trip.

- A walk to a stop, the wait, up to three vehicles, and a walk. Walks to and between stops are in a straight line with 30% added.
- Leaving at any time in a period, 7 to 8 AM to start with. The time is the median over departures every two minutes, or every five for a map in which every hexagon is a start.
- A transfer takes two minutes at least, or the walk when that is longer.
- At most 10 minutes of the first wait count in the travel time. Riders of infrequent service look up the timetable and leave home later. Without a limit, a trip that starts on an hourly train has a typical wait of 30 minutes, which hardly anyone spends at the station.
  - The first wait is the time until the last moment to leave for the same arrival. This moment includes the slack at a later transfer, so a rider who can leave later and still catch the same train is counted as doing so.
  - Waits for transfers count in full, because riders cannot avoid them.
  - The limit applies to a departure within an hour. If the next one is further away, the period does not really have that service, and the whole wait counts.
  - For trips to a place, the period is when people arrive. The limit then applies to how early they get there.
  - Drawn transit routes follow the same rule.
  - [TAG Unit M3.2](https://assets.publishing.service.gov.uk/media/664f4a03f34f9b5a56adcd6d/tag-m3-2-public-transport-assignment.pdf) of the UK Department for Transport uses half of the headway only up to headways of about 10 to 15 minutes, and shorter waits than that for longer ones. The exact figure of 10 minutes is a planning judgment, and Settings can change it.
  - The limit hides part of what better frequency gives. When a longer headway becomes a shorter one, only the wait under 10 minutes changes. Clear the field in Settings to compare frequencies.
- Drawn transit routes work too: their schedules become trips.

### Errors of 2.x that must not come back

| 2.x | Here | Held by |
|---|---|---|
| A two-way line costs half | One two-way path and two separate directions cost the same | `test/cost.test.ts` |
| Percentages and densities shrink with the area counted | An area half inside keeps its poverty rate and density | `test/analyses.test.ts` |
| Growth is copied to every block group of a tract | Added residents equal the file's total | `test/forecast.test.ts` |
| Compare ignores hidden transit routes on one side | Equal networks give no change, whatever is hidden | `test/compare.test.ts`, `test/serviceEquity.test.ts` |
| Title VI counts proposed transit routes as existing | A new one leaves the existing network's figures alone | `test/serviceEquity.test.ts` |
| A forecast without counts shows 1 to 5 riders | No count, no number | `test/ridersInApp.test.ts` |
| Results look current when they are not | Whatever a question depends on is in its fingerprint | `test/results.test.ts`, `test/analyses.test.ts` |
| Undo misses edits of attributes | There is one way to change a project | `test/projectStore.test.ts` |
| A shared bus counts all day for each of its transit routes | It counts where it works | `test/gtfsSchedule.test.ts` |

Other differences from 2.x are in [CHANGELOG.md](../CHANGELOG.md).

## Area Profile

**Answers:** who lives and works around this?

**Shows** residents, jobs and households, then themes: income, vehicles, age, housing, commuting. Choosing a figure colors the map by it: residents, households and jobs by density, and demographic shares by percent or estimated number. Both demographic units use the whole census area. Shape exports include the numerator in a separate field ending in `_count`. The table has a row for each thing and a total that counts nobody twice.

- Polygons count as they are, points and stops by their distance, lines along their length, transit routes around their stops or along the whole line.
- **Show as** is census areas to start with, as the survey publishes them. Hexagons and polygons spread those figures by where people live. The panel's totals do not depend on it.
- It starts from what is selected, otherwise from the study area, all drawn transit routes, or all drawings.
- It includes the station-area figures that FTA's land use scoring uses.

**Over time**, under **Period**, compares up to three surveys that end five years apart, and jobs in every year since 2010. The map has hexagons in place of census areas. The timeline along the bottom has the area's own total for each period, and the panel has the first period, the chosen one and the change. **Change** compares any two periods. A change within the margin of error reads **Unclear** and is gray on the map. The tables **By period** and **Jobs by year** have every number. Low-wage jobs, forecasts and maps of numbers are not available over time. The [method](methods/change-over-time.md) has the sources, the reasons and the limits.

**Code:** `src/engines/profile.ts`, `areaProfile` in `src/data/answers.ts`. Over time: `src/engines/overTime.ts`, `src/data/overTime.ts`, `src/data/jobsHistory.ts`, `src/project/overTime.ts`, `src/ui/OverTimeline.tsx`. **Tests:** `test/analyses.test.ts`, `test/overTime.test.ts`, `test/e2e/results.spec.ts`, `test/e2e/overTime.spec.ts`.

## Service Equity

**Answers:** who gains and who loses service?

**Shows** for minority and low-income residents their share of the change in trips beside their share of residents, the change in trips for them and for others, and whether the difference passes the agency's limit. With one network, today's trips for each group. The table has the transit routes that change, and whether each is a major change.

**Show as** divides the map into hexagons, census areas or polygons. The panel's figures do not depend on it.

**Show on map** leaves only the cells where a group's share of residents is at or above its average among everyone near the networks. FTA defines a predominantly minority area in a similar way. The classes, the panel, the table and exports stay those of all cells.

The method, what agencies do, and the federal position: [Service equity: method](methods/service-equity.md). The limit and what counts as a major change are in Settings.

**Code:** `src/engines/serviceEquity.ts`, `src/data/equity.ts`, `src/project/equity.ts`, `src/ui/results/EquityAnswer.tsx`. **Tests:** `test/serviceEquity.test.ts`, `test/e2e/compare.spec.ts`.

## Service Levels

**Answers:** how often does transit run, and who is near it?

Three views share the transit routes, the network, the area, the measure, the day and the time, so a view can be changed without starting again.

| View | What it has |
|---|---|
| **People** | The residents and jobs near transit of each class, and the same for five groups |
| **Streets** | Each street once, colored by all trips that go the same way on it, with the miles, revenue hours and revenue miles of each class |
| **Corridors** | The service along one or more drawn lines, in each direction |

**Measure** is frequency, first trip, last trip, span, hours with trips, trips per day, days of service or a frequency target. **Time** starts as midday.

**The frequency of a transit route** is the average of both directions in the chosen part of the day. The tables of People and Streets, the routes of Market Analysis, and Operating Cost at midday all have this one figure (`everyOfRoute` and `everyBothWays` in `src/engines/frequency.ts`). A street or a stop goes by all trips together, so its class can be better than that of any route on it.

**People**

- **Shows** the percent of residents and of jobs, each as a bar by class, then the same for minority residents, those in poverty, 65 and over, under 18, and households without a vehicle. The table has the residents near each transit route and near no other.
- Each person counts once, in the best class near them. Percentages are of the study area, or of another polygon chosen in the result. Without one there are only counts.
- **Not near** is a class of its own in an area. It is what the area has beyond the network's distances, and it is drawn only while it is selected.
- **A large network waits for Run,** by the rule of Market Analysis in `src/mapSize.ts`. So does Paratransit.
- **For frequency and a target,** a stop has the class of the trips that leave it the same way. **For any other measure,** it has the best class of the streets of its route within 90 feet. The total near transit is the same for every measure.
- A transit route that does not run that day covers nothing. One without a timetable counts in the last class.
- With **Best frequency of day**, the reference project gives 2.x's figures.
- Pieces between classes that are thinner than 30 feet are counted but not drawn.

**Streets and Corridors**

- **Shows** also the miles of street with service in each hour. The table has the streets with their transit routes, each transit route by itself with its span from the start of its first trip to the end of its last, and the hours of the day.
- The app treats parallel paths within 90 feet as one street and keeps buses and trains separate. Frequency adds trips going the same way, then uses the direction with more frequent service. A target includes trips exactly at the selected headway.
- **First trip, last trip, span and hours with trips** are those of the worse direction where trips run both ways, because riders also need the way back. That is the later first trip, the earlier last trip, the shorter span and the fewer hours. The two do not have to be the same direction for each measure.
- **Trips per day and days of service** combine both directions.
- **Hours with trips** counts clock hours with at least one trip, so breaks in service matter.
- **Frequency target** starts at the most frequent class of the project's standards, or at 15 minutes without any. The legend says which part of the day it tests.
- **Revenue hours** by class divide each route's revenue hours of the day, layover included, by how much of the running time of its trips is on each street. **None** has the hours on streets without a trip in the chosen part of the day, because the hours are those of the whole day. The sum over all classes is the total of Operating Cost for that day, unless an area leaves some out. Speed is taken as even along a trip, so a slow downtown street gets too few hours and a fast road too many. **Revenue miles** are trips times the length of their path. Days of service has neither, because its trips are of three days.
- **By hour** takes the trips of one clock hour together, as on the map. A street counts in an hour when at least one trip passes in it.
- **An area** cuts streets to within about 130 feet of its edge.
- **A corridor** is a drawn line in place of an area. Transit runs along it where its path is within 90 feet of the line and points within 30 degrees of it. A route counts when it does so for about 800 feet or more, which leaves out routes that cross or turn. The line is taken in pieces of about 260 feet, and each piece has a frequency, a first trip, a last trip and a number of trips for each direction. The panel shows the value that at least half of the pieces have or do better than. Buses and trains are not added together, and the better of the two counts. First and last trip are when a trip passes, so the span is from the first pass to the last.
- **Street names** are those of the closest street within 60 feet that points the same way. A row has no name when less than half of it has one, as with a train on its own tracks. In central Denver, 98% of the miles got a name. A name counts when it holds for about 800 feet, or when it is the longest.
- A pass time uses the departure plus the share of the average trip duration corresponding to the distance traveled. Times after midnight stay with the original service day. A new weekend day replacing another day appears as Days shifted.

**In code** the analysis is of two kinds, `coverage` for **People** and `frequency` for the rest. The menu, the setup and the names treat them as one, and `src/ui/results/ServiceInputs.tsx` changes a result from one to the other. Until version 22 of the project files they were two analyses, Transit Coverage and Service Levels.

**Code:** `coverage` in `src/data/answers.ts`, `src/data/serviceNear.ts`, `src/engines/byTransit.ts`, `src/engines/sharedStreets.ts`, `src/data/frequency.ts`, `src/data/streetRuns.ts`, `src/project/serviceLevels.ts`. **Tests:** `test/analyses.test.ts`, `test/serviceLevels.test.ts`, `test/frequency.test.ts`, `test/compare.test.ts`, `test/e2e/results.spec.ts`, `test/e2e/resultPanel.spec.ts`, `test/e2e/demand.spec.ts`.

## Travel Times

**Answers:** how far can people get from here, how long does it take to get there, and how many jobs are within reach?

**Show** has three views. They share the places and the transit settings, so a view can be changed without starting again.

| View | What it has |
|---|---|
| **Location** | Trips from or to one or more places, by **Direction**. **Map** shows the **Area within** up to three times, with its residents, jobs and square miles, or the **Minutes** for each part of the map |
| **Between** | Times from each place under **From** to each one under **To**, with arrows. A place is a point, a stop, a polygon or a zone |
| **Jobs** | The jobs that people in each part of an area can reach within a time limit, as a map |

[Transit trip assumptions](#transit-trip-assumptions) has the rules for trips by transit.

**Location, Area within**

- **Both directions** use one method. For trips to the location, the timetable is read backward and the period is when people arrive. The walk is up to the distance of **Walk to a stop** at the location and that of **Walk from a stop** at the other end, whichever way people go. So a difference between the directions comes from the timetable.
- **Travel** is **On foot**, **Transit** or both. The longest time is 60 minutes on foot and 120 by transit. The table has the figures from each place.
- Several places make one area, each spot once. The area of each place is kept too, for up to 100 places, so that one can be chosen on the map or in the table. Its figures come from its own area, so the places add up to more than all of them where they overlap.
- **On foot and transit** includes those who could simply walk, which 2.x leaves out.
- **Transit** has only what is around stops that a ride reaches sooner than a walk would. The walk to the first stop, the wait and the walk from the last stop are part of the travel time. It can include spots that are also in walking distance, where a ride goes there too.
- **A click on a place** in an area by transit works out the trip there. It uses the same timetable, walking speed and transfer rules as the map, with a departure every two minutes. The panel shows the middle departure, the quickest, and the slowest of nine in ten. The steps are those of the middle departure, and the first ride starts at the stop with the shortest walk to it. Someone who would get there sooner on foot walks, unless the result is by transit alone. The trip is not saved with the project. On Denver's feed, the total fell in the same time band as the map at all 39 places that were tried.
- A trip by transit uses GTFS feeds and transit routes drawn in the app. It does not use routes from OpenStreetMap, because those have no schedule. Without any transit route there is no answer.

**Location, Minutes**

- Each hexagon, census area or polygon has the time of its middle resident. The headline is the median resident.
- The walk is up to the distance of **Walk to a stop** at both ends, in both directions. With the shorter walk at the far end, as in the area, many hexagons would have no answer although half of them is within reach. With UTA's feed, the residents within 45 minutes of three places differed from those of the area by up to about a tenth.

**Between**

- **Two points** have one trip each way: the median over departures, as elsewhere.
- **A polygon** stands for the trips of its people. A trip starts at the middle of a group of nearby census blocks, up to 60 groups for each polygon, and counts by its residents. It ends at each block, which counts by its residents and jobs together. There is a departure every five minutes.
- **Shortest**, **Median**, **9 in 10 within** and **Longest** are over the trips that take up to two hours. **With a trip** is the share of all trips that do. A pair with a low share can look quick only because its far parts are left out, so the share is always beside the times.
- The walk is up to the distance of **Walk to a stop** at both ends.
- **Arrows** have the color of the median, for the 100 quickest pairs at most. A side without residents under **From**, or without residents and jobs under **To**, is named in a warning.
- A result with a polygon under **From** waits for **Run** the first time.

**Jobs**

- **Jobs** counts jobs up to a quarter mile from a stop, also beyond the edge of the map. It waits for **Run**.
- Two hours is the longest shown.
- **Compared,** in **Minutes** and in **Jobs**, the change for the average resident and for each group is the headline.

**In code** the analysis is of two kinds, `reach` for **Area within** and `times` for the rest. The menu, the setup and the names treat them as one, and `show` in `src/ui/results/TravelInputs.tsx` changes a result from one to the other.

**Code:** `reach` in `src/data/answers.ts`, `src/data/times.ts`, `src/data/tripTo.ts` and `src/tripTo.ts` (the trip to a place), `src/engines/journeys.ts` and `src/project/journeys.ts` (trips between areas), `src/ui/results/TripsAnswer.tsx`, `src/project/travelshed.ts`, `src/engines/walkShape.ts`, `src/engines/walkCost.ts`, `src/ui/results/TravelInputs.tsx`. **Tests:** `test/analyses.test.ts`, `test/near.test.ts`, `test/timetables.test.ts` (by transit, and each place), `test/demand.test.ts` (transfers, the router), `test/journeys.test.ts` (between areas), `test/e2e/results.spec.ts`, `test/e2e/feeds.spec.ts`, `test/e2e/demand.spec.ts`. (`test/times.test.ts` is about clock times in schedules.)

## Operating Cost

**Answers:** what does this network take to run?

**Shows** cost per year, vehicles, the fleet with spares and revenue hours, and riders per hour and per trip where there are counts. It draws nothing on the map. The table has transit routes by type of day and year.

- **Hours:** revenue hours are running ÷ (1 − layover), platform hours are revenue ÷ (1 − deadhead). Both shares are of the hours that they are part of, as in the costing tool. Both directions always count. A one-way line that is not a loop adds its empty trips back.
- **Cost** is the rate times revenue hours, or platform hours if chosen in Settings. Feeds with vehicle assignments use the layovers in them.
- **Vehicles of a drawn transit route** come from its cycle time and frequency.
- **Vehicles in a feed** are the most at once. A bus is with the chosen transit routes from the start of a trip until its next one, when that is on them too, and otherwise until its wait is over, an hour at most. So the figures of single transit routes do not add up to the network's, and do not say how many buses a cut saves.
- **Riders of a network** per hour are all boardings over all hours, never an average of the transit routes' own.
- **Riders per hour by midday frequency** shows once four transit routes have riders.
- **Standards** in Settings are classes with a least frequency, hours and riders per hour. A transit route is in the class of its midday frequency until someone chooses another. **Below standard** names what is missed. A frequency has a tenth to spare, and a period that is within the hours for under 30 minutes is not judged.
- **A linked side** shows the costing tool's figures instead ([Costing link](costing-link.md#costs)).

**Code:** `src/engines/cost.ts`, `src/engines/gtfs/`, `src/data/costs.ts`, `costOf` in `src/project/transit.ts`, `src/engines/standards.ts`, `src/ui/results/RidersChart.tsx`. **Tests:** `test/cost.test.ts` (drawn), `test/gtfsSchedule.test.ts` (vehicles in a feed), `test/timetables.test.ts`, `test/standards.test.ts`, `test/costingLink.test.ts`.

## Market Analysis

**Answers:** where can homes and jobs support frequent transit, and which transit routes and lines run where they do?

Two views are at the top, **Places** and **Routes**. They share the study area, the transit routes and the time of day.

**Places**

**Shows** hexagons of 0.3 square miles on a fixed grid, cut at the boundary, and the residents and jobs in each class. It opens on supported service. Transit demand, residents, jobs or one group can be shown instead.

- Each block's people and jobs go to the hexagon that holds its inside point. Only blocks inside the boundary count. Densities and classes are those of the whole hexagon ([geography](geography.md)). Hexagons without anybody are not drawn.
- **Not near transit** counts only the blocks that a network does not reach, by the distances of Buffers. Its time of day starts as midday, as in Service Levels.
- **Underserved** counts those with half of the trips that the rating of their place stands for, or fewer.
- **Entire project** covers everything drawn and every transit route, and what is within 1 mile of them. Otherwise **Around** has the routes, places and study areas that the map is about.
- **Distance** is a straight line in miles or a walk along streets in minutes, 1 mile to start with. It applies to points, lines and transit routes. A polygon counts as it is. Places that already have different distances can each keep their own.
- **Separate areas** gives each place an area with totals of its own, in place of hexagons, census areas or polygons. Areas may overlap. The total for all of them counts shared land once.

**Routes**

**Shows** the rating of the residents and jobs near transit routes and lines. **Show segments** divides each of them where the rating changes, and is on to start with. Without it, each has one rating as a whole, so strong and weak parts average out. The map is colored by the rating either way. Both are calculated together, so the switch shows the other at once.

- With nothing selected, the panel sums up all of the routes: route miles by rating with segments, and routes by rating without.
- **A selected route or segment** has a bar with its residents and jobs per acre. Jobs count twice, as in [demand per acre](#demand-per-acre). The lines across it are the densities that the ratings start at.
- **Scheduled** is the frequency that each runs in the chosen part of the day. The panel and the table add trips, directness, how much runs both ways, and speed.

**Percentiles**

- They say which share of the network is less dense. They never change a rating, because the densest part of a sparse network would otherwise always look strong.
- A route is ranked among the routes of the network, each counted once. A segment is ranked among the miles of all segments, without the parts that have no stops. A street with several routes counts once for each of them.
- They are of the whole network, whichever routes were chosen. For a few routes, the app therefore looks at the residents and jobs near all of them. A line is ranked in the network without being part of it.
- A network of fewer than 10 routes has no percentiles. There are none either when a part of the network cannot be downloaded or is too large.

**Residents and jobs reached**

- **Residents reached and Jobs reached take every transit route to run the same,** every 15 minutes at 12 mph. So they say where a transit route goes, not how it runs. Agencies run more where more people ride, and more people ride where they run more. With the timetable in it, this would partly measure itself ([the test](archive/8a-after-studies.md#the-route-score-without-the-timetable)).
- The time is the walk, half of the 15 minutes, the ride and the walk. Stops within 0.13 miles of each other are one place.
- **One-seat trip up to** is this time limit. It is a yardstick for where routes go, and not a travel time.
- A loop reaches little, because the way back is long. Transfers are left out, so one that feeds rail looks weak.

**Segments**

- A route is taken along the path of its most used pattern, and divided at its stops into pieces of at least half a mile. A drawn route is divided at its stops as well.
- Residents and jobs within the distances of Buffers go to the nearest piece, so each counts once. Those near a branch that the most used pattern does not take are left out. Land is shared in the same way. [Demand per acre](#demand-per-acre) then gives the rating of a piece.
- Neighbors with the same rating are one segment. After that, the shortest segment below **Shortest segment**, 1 mile to start with, joins the neighbor that is most like it. Their rating together is worked out again, until none is too short.
- A stretch of more than 2 miles between two stops, such as a freeway, is a segment by itself without a rating. It says **No stops**.
- **Scheduled** counts the trips that ride at least half of the segment, in the chosen part of the day. **Revenue hours** divide the route's hours per year by the running time that its trips spend on each segment.
- **Stop boardings** adds up the counts at the stops of the segment, in both directions, when the project has counts for stops. A count includes every route that serves the stop. **Stops with counts** says how many there are when some are missing.
- It describes land use and not riders. A weak middle can carry people between two strong ends. A segment near a threshold changes its rating with small changes of the threshold or the shortest segment.

**In code** the analysis is of two kinds, `demand` for **Places** and `routeReach` for **Routes**, with and without segments. Routes was an analysis of its own, Route Access, until version 22 of the project files.

**Code:** `src/engines/demand.ts`, `src/engines/hexagons.ts`, `src/data/demand.ts`, `src/engines/connections.ts` and `src/data/routeReach.ts` (Routes), `src/engines/segments.ts` and `src/data/segments.ts` (segments), `src/engines/ranks.ts` (percentiles), `src/analyses/shades.ts` (what it can be colored by), `src/data/geography.ts` (how the area is divided), `src/ui/results/MarketInputs.tsx`, `src/ui/results/RoutesAnswer.tsx`, `src/ui/results/RatingPanel.tsx`. **Tests:** `test/demand.test.ts`, `test/segments.test.ts`, `test/ranks.test.ts`, `test/analyses.test.ts`, `test/nearData.test.ts`, `test/e2e/demand.spec.ts`, `test/e2e/firstUse.spec.ts`.

## Commute Flows

**Answers:** who commutes into a place, where do its residents commute to, and how large are the flows between places? Which of these commutes have a transit trip?

**Commutes** has three views:

| View | What it has |
|---|---|
| **Into** | Where the people who work in a location live |
| **Out of** | Where the residents of a location work |
| **Between** | The flows between two or more locations, or between the cities of one |

**Shows** the number of workers, the share who live or work in the location itself, and the main places at the other end, each with the share of that place's workers that its flow is. The table has every place and every tract of the map. The map has arrows, and for **Into** and **Out of** also the workers per square mile by tract, up to 30 miles around.

- **A worker counts once,** with their main job. The Census Bureau calls these primary jobs.
- **Into, Out of** and **Pay** choose from one answer, so none of them asks again.
- A commute between two states is in the files of both. Each end counts only from the file of its own state.
- Every number of workers goes through `jobsText`, `roundJobs` or `shareOf` in `src/engines/flows.ts`, which have the rounding.
- **Transit** says which commutes the arrows stand for: **All**, **With** a transit trip or **Without** one. All commutes come with the answer. The other two are calculated for the places around the location, up to 30 miles away, and wait for **Run**.
- **Between** is an answer of its own. **Locations** can mix cities, counties and polygons. Each is one place, or stands for the cities in it. One location alone always stands for its cities. With **All**, it needs no transit routes. Otherwise it waits for **Run**. It then sorts the commutes by the fewest transfers within a time limit, or by why there is no trip. It works for one network or compares two.
- **Arrows** sets how many of the largest flows are drawn, 10 to start with and up to 50. The table always has all of them. Changing the number, or choosing one place on the map, does not calculate again.
- The method and its limits: [Commute Flows: method](methods/commute-flows.md).

| When | It says |
|---|---|
| No location chosen | No location chosen |
| Commutes with or without a transit trip, and no transit routes | No transit routes |
| Two of the polygons overlap | Polygons overlap, commutes there count in each |
| The area is too large for the blocks of its tracts | Area too large |
| States with different years | The years, as for other jobs |
| The survey cannot be loaded | Work from home could not be loaded |

**Code:** `src/data/commuteFlows.ts`, `src/data/connections.ts`, `src/data/flows.ts`, `src/engines/flows.ts`, `src/engines/connected.ts`, `profileByRides` in `src/engines/raptor.ts`, `src/engines/arrows.ts` (where arrows end), `src/engines/sharedBorders.ts`, `src/project/flows.ts`, `src/ui/results/FlowsAnswer.tsx`, `src/ui/results/ConnectionsAnswer.tsx`, `src/ui/results/LocationFields.tsx`, `src/ui/PlaceSearch.tsx`, `src/map/arrow.ts`, `src/map/flow.ts`, `tools/flows.mjs`. **Tests:** `test/flows.test.ts`, `test/connections.test.ts`, `test/e2e/flows.spec.ts`.

## Ridership Forecast

**Frequency** in `src/ui/results/RidershipAnswer.tsx` uses `frequencyRows` in `src/ridership.ts` for one uncounted new bus route with a peer estimate. The four rows scale the current weekday timetable, with the project's Typical Trips elasticity for boardings. [Calculation and limits](methods/ridership.md#frequency-of-a-new-transit-route).

**Answers:** how many riders would this change, or this new transit route, bring?

**Shows** existing riders and three scenarios of equal weight, **Conservative**, **Typical** and **Optimistic**, with the change and the cost per rider. For a new transit route, the counted ones it is compared with, each of which can be left out.

- It always compares the two networks, and needs average weekday boardings: typed on a transit route, or from a file that names them by number, id or name.
- The method and its limits: [Ridership: method](methods/ridership.md). How well it does: [validation](methods/ridership-validation.md).

| When | It says |
|---|---|
| No count | Weekday riders needed |
| A count, and no trips on the day | Riders without weekday trips |
| Fewer than 3 to compare with | Too few transit routes with riders |
| More than twice or less than half the trips | Over twice or under half the trips |
| Too few loops, or too few that are not | Loops and other transit routes compared |
| The third closest has under half or over twice its demand or trips | Few similar transit routes |

**Code:** `src/engines/ridership.ts`, `src/engines/riderCounts.ts`, `src/data/ridership.ts`, `src/project/riders.ts`, and `src/ridership.ts`, which works the riders out on the page. **Tests:** `test/ridership.test.ts`, `test/riderCounts.test.ts`, `test/ridersInApp.test.ts`, `test/e2e/compare.spec.ts`.

## Stop Analysis

**Answers:** are stops well spaced, which ones matter, where do riders change between transit routes, and how long do they wait?

**Show** has two views. **Stops** draws a dot for each stop, colored by trips and sized by boardings where there are counts. The table has trips, frequency, the transit routes to transfer to, the distance to the next stop, and the neighbor it could be combined with. Transfers count every transit route of the network, also when the result is about a few of them. **Stops** offers only the stops of the chosen transit routes. **Transfers** draws the places where riders change.

- **One stop** can be chosen on the map or in the table. The panel then has the stop before and after it on each transit route, each way, by the pattern with the most trips there. The distance is a straight line. The distance along the transit route shows where it is more than 10% longer. It is left out when the path passes the stop on another part of a loop. Below are the nearest four stops within half a mile, and the transit routes within transfer distance. A stop on the map has the same details without a result, for the network and the type of day of the project.
- **Transfer distance** is the walk to transfer in Settings, divided by 1.3 for a straight line. A quarter mile comes to about 1,015 feet. Every analysis goes by it, and so do route sheets.
- **For chosen stops,** the Stops view has the median wait from each arriving transit route to each departing one, by direction. A wait over two hours is no connection. Drawn transit routes show no waits here, because their clock times are made up.
- Compare is not offered: it has one network at a time.

**Transfers**

- **A transfer place** is a group of stops within 330 feet of each other that have at least two transit routes together. The distance can be changed. In the timetable of RTD in Denver, 94% of the pairs of crossing routes with a transfer have stops that close, and only 5 of 1,159 places are wider than 1,000 feet. At 660 feet, 113 of 837 are, because one place runs into the next.
- **A wait** is the time from an arrival to the next departure of the other transit route, after the walk between the two closest stops and at least the transfer time. The median of a place counts each connection as often as it is possible.
- **For a drawn transit route,** the wait is half of its headway, and a ~ marks it as an estimate.
- **A crossing without transfer** is where the main paths of two transit routes cross at 30 degrees or more and no two of their stops within transfer distance lie within half a mile. Several crossings of the same two within a quarter mile are one. An express route on a freeway has many of these, and most need no stop.
- **A result about some transit routes** has their connections with every other route of the network.

**Code:** `src/engines/transferPlaces.ts`, `src/engines/transfers.ts`, `src/data/stops.ts`, `src/project/transfers.ts`, `src/stopDetails.ts` (one stop), `src/engines/stopPlacing.ts` (placing them on a drawing). **Tests:** `test/transferPlaces.test.ts`, `test/timetables.test.ts`, `test/gtfsNetwork.test.ts` (waits), `test/stopPlacing.test.ts`, `test/e2e/feeds.spec.ts`.

## Paratransit

**Answers:** where does the ADA require paratransit, who is inside, and what trips, hours and cost would a change bring?

**Show** has three views, **Area**, **Demand** and **Cost**. They share the transit routes, the exemptions, the distance and the rules of the area, so these are set once.

### ADA service area

**Area** shows square miles, residents, those with difficulty walking, with a disability, and 65 and over, and jobs. The map shows the area and the gaps that were filled. For each transit route, the panel has a checkbox for **ADA paratransit** and what only that transit route adds. **Network** set to **Change** shows what is gained, kept and lost ([below](#what-a-change-gains-and-loses)). The table also has the first and last time in service on each type of day.

**A click in the area** shows the transit routes whose corridors contain that place, each with its own buffer, path and hours. In a filled gap, it shows the corridors that border the gap. The corridors are worked out again for this and are not saved (`src/corridors.ts`). The figures stay those of the whole area.

**The timeline** along the bottom of the map shows the area in service at any time of a weekday, Saturday or Sunday. The panel has the figures for that time beside those of the peak extent. The table **By time** has every stretch of the days that are ready. A shape export also has the area for every stretch of the day that the timeline shows.

The rule is [49 CFR 37.131](https://www.ecfr.gov/current/title-49/section-37.131). The exemptions are in [37.121](https://www.ecfr.gov/current/title-49/section-37.121). The app follows each part of the rule in this way:

| The rule | In the app |
|---|---|
| Bus: ¾ mile on each side of a fixed route, and around its ends | A corridor around the whole path, and not circles around stops |
| Rail: ¾ mile around each station | Circles around the stations in service |
| Small areas that corridors surround are served too | Gaps are filled up to a size that you can change. The rule gives no size |
| An agency may widen a corridor to 1½ miles outside its core area | **Distance** can be raised for the whole result, up to 3 miles for a study of a wider area |
| No service where the agency has no legal authority | **Within** limits the area to a study area, such as a jurisdiction |
| Commuter bus, commuter rail and intercity rail are exempt | You mark each transit route as required or exempt |
| The same days and hours as the fixed route | The timeline. FTA says that a corridor needs no paratransit while its route is [not running](https://www.transit.dot.gov/faq/civil-rights-ada/how-are-operating-hours-complementary-paratransit-service-determined) |

- **Corridors.** A bus route has ¾ mile on each side of its whole path, and a round end. In a timetable, trips that take another street count too, during the hours when they run. A rail line has a circle of ¾ mile around each station. Ferries and gondolas are treated as rail. The rule allows up to 1½ miles outside the core area, and the app goes up to 3.
- **Classification.** Commuter rail starts as exempt. Every other transit route starts as required, until someone changes it. The choice belongs to the transit route, so every result uses the same one.
- **Peak extent.** It is every corridor in service at any time in the weekday AM or PM peak. The peaks are the parts of the day in Settings that contain 7:30 AM and 4:30 PM. **All service hours** covers all three types of day instead. A warning names transit routes that run only outside the peaks.
- **In service.** A pattern is in service from its first departure to its last arrival, rounded outward to 15 minutes. A break longer than 120 minutes ends a stretch of service. Each pattern counts by itself, so a branch counts only when it runs.
- **Without a schedule,** a drawn transit route counts at all times, and a warning names it.
- **The area at a time of day** follows the same rules as the peak extent, including the gaps. It uses only the corridors in service at that time. It changes when a pattern starts or ends its service, so it stays the same during a stretch of the day. The number of transit routes counts those with a requirement that are in service. With a study area, it counts only those whose corridor reaches the study area.
- **Trips after midnight** belong to the service day that they started on, as in the timetable. The timeline runs from 3 AM to 3 AM. A trip that is still running at 3 AM is shown up to that time.
- **Gaps** that corridors surround are filled up to 1 square mile. They are part of all figures and also have a figure of their own.
- **Only this transit route** is what the area would lose without it. The gaps are filled again before the difference is taken. The figures of several transit routes do not add up, because corridors overlap.
- **Peak only** marks a transit route whose weekday trips all fall within an hour of the peaks. It helps to find commuter buses, which the rule exempts. A timetable does not identify them.
- **Residents with a disability and residents 65 and over** come from the census rates of the residents inside. They are not the number of people who are eligible for paratransit.

**Where it stops being valid.** It is a planning measurement and does not determine whether an agency complies. An agency's plan may define its core area, its stations or its boundaries differently. Section 8.4 of FTA Circular 4710.1 was not checked, because FTA's site did not provide the file. Distances are straight lines over water, highways and parks. Trips that are not in the timetable, such as school extras, have no corridor.

**Speed.** Paths are simplified to within 25 feet and edges to within 10 feet. For the timetable of Denver's RTD, with 131 transit routes, this changes the area by 0.03%. The first answer took 8 seconds and an answer after a change took 5, plus the download of census data. What each transit route adds was compared with joining all the others from the start. For all 131, the difference was at most 0.002 square miles.

The timeline is calculated in the background after the answer, and it waits while other results are being calculated. For the same timetable, a weekday has 95 stretches and was ready about 10 seconds after the answer. In **Compare**, a weekday took about 30 seconds. At ten times of day on a made-up network, the area was within 0.001 square miles of one joined from the start. The figures use the exact areas. The shapes on the map and in exports are simplified to within 30 feet. The timeline is not saved with the project, so it is calculated again after you open one.

### What a change gains and loses

**Change** compares the existing network with the proposed one. **Compared with** sets a second distance beside the first, so ¾ mile and 1½ miles can be compared with one network or with two.

- **The table** has square miles, residents, those with difficulty walking, with a disability, and 65 and over, and jobs, for what is gained, kept and lost.
- **Trips per year** estimates the trips that begin in what is gained and the trips that are lost, with the method of the **Cost** view. It needs the agency's trips per year in Settings. It is only shown for the whole network, because the agency's count is about all of it.
- **A click on a gained or lost piece** shows who is there, its trips and the transit routes that cause it.
- **Disability and difficulty walking** come from survey rates by census tract. For a small piece they are rough, and the yellow warning icon says so.

### Trips and cost

**Cost** shows trips, revenue hours, cost, trips per revenue hour, peak vehicles and cost per trip in a year. **Existing** is what the agency counts today. **Low**, **Typical** and **High** are the scenario. Below that are the paratransit area with its residents and jobs, and trips per resident. The map shows where the trips would begin, per square mile. **Demand** shows who is in the area on the map: residents with difficulty walking, residents 65 and over, all residents, or jobs. The formulas, sources and limits are in [Paratransit: method](methods/paratransit.md).

- **Existing** is always the existing network, all of its transit routes and the distance in use. The scenario can differ from it in the network, the transit routes or the distance, which goes up to 3 miles. If nothing differs and there is no growth, there are no cases.
- **The area** is the one of the **Area** view, with the same exemptions.
- **The agency's figures** are in Settings, under Paratransit, and every result uses them. Without trips per year, there is no estimate, and the map shows residents with difficulty walking.
- **The page works out the estimate** from the areas in the answer. A new rate or count therefore changes the figures at once. A locked result keeps the estimate that it was locked with.
- **Trips on the map** are shared out by residents with difficulty walking. The places where trips end are not known.
- **No rider records.** The app has no place for names, addresses or trips of single riders.

**In code** the analysis is of two kinds, `adaArea` for **Area** and `paratransit` for the rest. The menu, the setup and the names treat them as one.

**Code:** `src/data/adaArea.ts`, `src/engines/serviceArea.ts`, `src/engines/serviceHours.ts`, `src/engines/changedAreas.ts`, `src/project/ada.ts`, `src/timeline.ts`, `src/ui/Timeline.tsx`, `src/ui/results/AdaAnswer.tsx`. For trips and cost: `src/engines/paratransit.ts`, `src/project/paratransit.ts`, `src/paratransit.ts`, `src/data/paratransit.ts`, `src/ui/details/ParatransitSection.tsx`, `src/ui/results/ParatransitAnswer.tsx`, `src/ui/results/ParatransitInputs.tsx`, `src/ui/results/paratransitRows.ts`. **Tests:** `test/adaArea.test.ts`, `test/adaTimes.test.ts`, `test/serviceArea.test.ts`, `test/ada.test.ts`, `test/timetables.test.ts`, `test/e2e/adaArea.spec.ts`, `test/paratransit.test.ts`, `test/paratransitResult.test.ts`, `test/e2e/paratransit.spec.ts`.

### Commingling

The fourth view of Paratransit. It can be chosen once a polygon is marked as a microtransit zone. Results from before that are about an ordinary polygon still open.

**Answers:** would ADA trips on the vehicles of a microtransit zone cost less than separate service?

**Shows** vehicles, hours and cost for **Separate** and **Commingled** side by side, and the change. **Break-even** is the share of paratransit hours that has to be saved for the same cost. A second table has the change in cost if 50%, 75% or 100% of those hours are saved. Below that are the waits, the ADA rides, and the trips inside the zone. It has no map. The formulas, sources and limits are in [Commingling: method](methods/commingling.md).

- **One zone** at a time. The service and the rate are those of the [microtransit zone](#microtransit), or else those of the result, and the zone's trips are its typical case.
- **ADA trips in the zone** are estimated from the paratransit trips per year in Settings. You can type a count in their place. It is cleared when you choose another zone. **Growth per year** and **Year** take the estimate to a later year. Without either, the result asks for the trips per year.
- **Only ADA trips with both ends in the zone** and in its hours are in the figures.
- **The page works out the cost.** Rates, days per year and the shares of hours saved change the figures at once.

**Code:** `src/engines/commingling.ts`, `src/engines/dispatch.ts`, `src/commingling.ts`, `src/data/commingling.ts`, `src/ui/results/ComminglingAnswer.tsx`, `src/ui/results/ComminglingInputs.tsx`, `src/ui/results/comminglingRows.ts`. **Tests:** `test/commingling.test.ts`, `test/comminglingResult.test.ts`, `test/e2e/commingling.spec.ts`.

## Microtransit

Microtransit shows requests, vehicles in service, average wait, served and unserved for a weekday or the first available weekend day. Only active zones contribute. Wait is weighted by riders picked up. Annual productivity and cost per ride use completed rides.

**Answers:** what trips, vehicles and cost would an on-demand zone have?

**Shows** weekday trips, vehicles in service, vehicles needed, shared trips, revenue hours, cost, trips per revenue hour and cost per trip for the **Low**, **Typical** and **High** case. For one zone, a table shows the wait, the trips served and the cost with one vehicle fewer and up to two more. For several zones, a table shows each of them. The map shows typical weekday trips per square mile where they begin or end, without those at hubs. A bar at the bottom of the map plays the first simulated weekday of the typical case. The formulas, sources and limits are in [Microtransit: method](methods/microtransit.md).

- **A zone** is any polygon or study area. The setup starts with the selected polygons, or else with every microtransit zone of the project.
- **A microtransit zone** is a polygon with **Microtransit zone** turned on. It has its own hours, target wait or number of vehicles, trip pattern, hubs or set points, rate per hour and minimum vehicles, and every Microtransit and Commingling result about it uses them. Any other polygon uses the settings of the result.
- **Zones with different settings** can be in one result. The map shows the first type of day on which any of them runs, so a zone without service that day has no trips on the map. The table of waits is for each zone's own first type of day.
- **The hours** are set for each type of day and can go past midnight, up to 3 AM. It starts with weekdays from 6 AM to 8 PM and no service on weekends.
- **The vehicles and the wait** follow from each other. One of them is set, and the other field shows, in gray, what the answer found for the typical case. A typed number of vehicles clears the target wait and the minimum. The answer then has the average wait and the share of trips served. In either mode the ratios count only completed rides. Hours include paid time to finish accepted rides after closing. A zone with demand needs two distinct usable trip ends.
- **Estimate**, beside the empty field in the details of a zone, runs the analysis for that zone. The number that comes back says that it is estimated. It goes when the zone changes.
- **Shared trips** is the share of riders who have someone else on board for some of the way. **Shared rides** applies to public trips in Microtransit and Commingling. **Off** serves one booking at a time. **Short detours** starts new zones at a limit of half the direct ride time or five extra minutes, whichever is less. A tighter limit in Settings applies. **Long detours** uses the limit in Settings, initially half the direct time plus five extra minutes. On a ten-minute trip these choices allow zero, five and ten extra minutes. Existing zones with sharing enabled use Long detours. ADA bookings retain their own rules.
- **Trips** go anywhere, to or from hubs, or between set points. Hubs and set points are points in the zone or up to a mile outside it, and the list offers only those. Without a hub, or with fewer than two set points, a pattern has no answer.
- **People near set points** are the residents and jobs in the zone within ¼ mile of one, in a straight line. Only they make trips there.
- **The replay** takes 7.5 seconds. It is worked out when someone plays it, with the vehicles of the answer, and is not saved. Each trip starts at its simulated pickup and is drawn slower than it would be, so that it can be seen. For people who ask their computer for less motion, all trips of the day show at once and nothing moves.
- **The page works out hours and cost** from the vehicles in the answer. A new rate, other days per year or another allowance therefore changes the figures at once.
- **The same question always gives the same answer.** The simulated days use fixed random numbers.
- **Warnings** name zones over 15 square miles, zones that overlap, zones without residents or jobs, zones that would need over 60 vehicles in service, hubs that are too far away, trip patterns without a rate of their own, and a number of vehicles that serves under 95% of typical trips.

**Code:** `src/engines/microtransit.ts`, `src/engines/dispatch.ts`, `src/project/microtransit.ts`, `src/microtransit.ts`, `src/data/microtransit.ts`, `src/replay.ts`, `src/map/replay.ts`, `src/ui/results/MicrotransitAnswer.tsx`, `src/ui/results/MicrotransitInputs.tsx`, `src/ui/results/microtransitRows.ts`, `src/ui/results/zoneWords.ts`. **Tests:** `test/microtransit.test.ts`, `test/replay.test.ts`, `test/dispatch.test.ts`, `test/zones.test.ts`, `test/e2e/microtransit.spec.ts`, `test/e2e/zones.spec.ts`.
