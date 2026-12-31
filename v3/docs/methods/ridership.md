# Ridership: method

This analysis estimates how many people would ride a changed or new transit route on an average weekday.

- **For a route that changes,** the app starts with the route's current ridership. It then adjusts that number for the change in service.
- **For a new route,** the app looks at similar routes that already have ridership counts. It uses their boardings per revenue hour.

Both methods give a range, not a single number. Both need real ridership counts. Without counts, the app gives no estimate.

The method was approved on December 23, 2026 (decision G6). You can change the elasticities for your own project. They are in **Settings**, under **Ridership elasticity**.

We tested the method on 420 bus routes at five agencies, 16 new routes and 75 service changes. The results are in [Ridership: validation](ridership-validation.md).

## Boardings from a file

The app matches route and stop names before adding boardings. It calculates weekday, Saturday and Sunday counts separately. A zero is a reported count. An empty cell gives no count.

- **Reporting groups.** For the same route, stop, type of day and part of service, two counts can describe different agencies or seasons. The app checks for a column that separates them. It also asks which reporting period to use when years, months, quarters, dates or weeks differ. Each choice filters the entire table before totals are calculated. The panel uses the original column heading. A blank value appears as **(blank)**.
- **Agency names.** Compare against every agency name in the project's feeds, ignoring case and extra spaces. If the project's feeds name one agency and exactly one value matches it, use it. If Agency A reports 300 boardings and Agency B reports 900 for Route 1, a project with a feed for A alone gets 300. If the feeds name several agencies and just one value matches, the planner chooses, because another value may be a short form of a second agency, such as "UTA". If several values match, the planner chooses when their counts compete. Choosing a value that matches no feed leaves out the feeds of the agency that did match. A matching agency limits the search to feeds that list it. A name match alone cannot resolve two routes with the same number inside one feed.
- **Repeated rows.** After filtering, two counts for the same item, day and part stop the import unless both are zero. This includes rows with different numbers. An extra column can separate them if its values distinguish the rows unambiguously. Boarding counts, alightings and coordinates never serve as choices. A labeled monthly or annual total cannot be used as a daily count. A plain Riders column is assumed to be weekday boardings.
- **Routes.** Use the rows without a stop when they have counts for that day. Otherwise add the stop rows. The individual stops keep their counts either way.
- **Parts.** Add the directions, branches, patterns, trips or time periods unless a row marked Total, All, Both or Combined covers them. For example, a total of 400 covers 220 northbound and 180 southbound. A morning total leaves afternoon trips separate. The app skips a footer with Total in a route field.
- **Overlapping totals.** A northbound count for the whole day and a morning count for both directions both include northbound morning riders. If there is no overall count, the app skips the counts in that table and names the affected route or stop.
- **Older imports.** Saved counts do not include the original rows. Import the source file again to correct a count that included the same riders twice.

### Very high riders per revenue hour

Ridership Forecast warns when existing weekday boardings divided by existing weekday revenue hours exceed 150 for a bus. It checks each counted route and each similar route used in an estimate once. It skips rail and routes without positive trips and hours. A count with no weekday trips has a separate warning.

The warning leaves the count and the estimate in place. Check the count period and the service date. The highest rate in the [five-agency check](ridership-validation.md#bus-count-warning) was 84.8. The limit is deliberately higher so a busy route seldom triggers a warning. A lower rate does not verify the units.

## A transit route that changes

The app uses this formula:

Riders after = riders today × (trips after ÷ trips before) ^ **elasticity**

Here are two examples for a route with 1,000 weekday riders and 40 weekday trips.

| | Elasticity | Increase to 60 trips | Cut to 30 trips |
|---|---:|---:|---:|
| Weakest effect | 0.3 | 1,130 | 920 |
| Middle | 0.65 | 1,300 | 830 |
| Strongest effect | 1.0 | 1,500 | 750 |

The app counts trips over the whole weekday. This means that it treats added frequency and longer hours in the same way. In Pittsburgh, two [tests of lower weights for early and late trips](../research/service-span.md) increased forecast error where those trips changed.

### Where the numbers come from

| Source | Elasticity | What we read |
|---|---|---|
| [Berrebi, Joshi and Watkins, 2021](https://arxiv.org/pdf/2002.02493), on bus routes in Portland, Miami, Minneapolis and Atlanta from 2012 to 2018 | 0.66 to 0.78 | The full paper |
| Evans, 2004, on frequency, as cited in [Litman's review](https://www.vtpi.org/tranelas.pdf) | 0.5 on average | The review only |
| Evans, 2004, on service expanded to new areas, as cited in the same review | Usually 0.6 to 1.0. Some results were under 0.3 or over 1.0 | The review only |
| [Our own test](ridership-validation.md#transit-routes-that-change) | 0.65, with a likely range of 0.42 to 0.88 | |

Some studies compare different routes at one point in time. They find much higher elasticities, from 1.2 to 1.5. The reason is that agencies run more trips where more people already ride. Berrebi and the other authors show both kinds of result from the same data. We do not use the higher values. We also do not use the [Montréal study](https://tram.mcgill.ca/Research/Publications/STM_Elasticity_COVID.pdf), because it is the same kind of comparison.

### How it did on real changes

We tested the formula on [50 service changes in Pittsburgh](ridership-validation.md#transit-routes-that-change). The middle elasticity was 0.65. Cuts and increases gave almost the same result. In Portland, 25 changes gave 0.44.

Larger changes had less predictable results. This is why the app applies a range to the elasticity. A flat percentage would not get wider as the change gets larger.

The published range of 0.5 to 0.8 describes the average route. Only 32% of the individual routes in Pittsburgh fell inside it. The app uses 0.3 to 1.0, which held 60% of them.

### Rules

1. **Very large changes.** The app shows a warning if trips more than double or fall by more than half. We had almost no test cases beyond that point.
2. **Faster or slower trips.** The app multiplies riders by (minutes per mile after ÷ before) ^ −0.2 to −0.6. These values come from [Litman's elasticities](https://www.vtpi.org/elasticities.pdf). The Pittsburgh data were not strong enough to test them. The app uses minutes per mile so that a longer route does not count as a slower one.
3. **A new path.** If the path changes, the app also adjusts for the number of likely riders near the stops. It uses the same elasticities, 0.3 to 1.0. This is our assumption, because we found no published value. If more than half of the likely riders are new, the app treats the route as a new route. Likely riders are counted the same way as in the Demand map. Residents are adjusted for the vehicles they have at home, and each job counts as two.
4. **A different kind of route.** The app treats the route as new if a loop becomes a two-way line, or if a two-way line becomes a loop. It does the same if a bus route becomes rail. For a loop, one trip is one full circuit.
5. **Several routes together.** The app adds up the middle estimates. The range for the total is narrower than the individual ranges added together, because high and low results partly cancel out. The app squares the distance from the middle for each route, adds them, and takes the square root. For routes that change, the range is never narrower than an elasticity of 0.5 to 0.8 would give.
6. **Routes that replace each other.** When several routes replace one, or one replaces several, the app estimates them as one route. It adds up their riders and their trips. The likely riders nearby and the minutes per mile are averages, weighted by the trips of each route. The riders of the single routes are not estimated. This is our assumption, and we have not tested it on real changes. If a route has no count, if buses are mixed with rail or loops with two-way lines, or if most likely riders are new, the app estimates each route separately. Each original route contributes once to the baseline, also when someone sets **Change of** for one of the branches. A proposed branch left without a match uses the new-route method. If it lacks peers, it has no estimate. When the branches are estimated separately, the first one that was drawn is compared with the original and the others are new routes. The forecast can therefore depend on the order in which they were drawn.

## Comparing run time and cost

**One-way run time** shows the minutes for a trip on the same main pattern used for minutes per mile. For a drawn route the first pattern uses its own Run time when provided. Otherwise the app divides its miles by the route speed and multiplies by 60. For a timetable the app averages positive weekday trip durations on the most frequent pattern in the first direction. An asymmetric return trip can take longer or less time. Other timetable summaries may average both directions.

One circuit counts as one trip on a loop. The times exclude layover. The app calculates the difference before rounding each value to whole minutes. The panel shows this comparison for a single paired route. The table also shows it for individual pairs in a larger result. There is no combined time for a group, a network or a route without both times.

At 12 mph, five miles take 25 minutes and six miles take 30. A detour adds five minutes for someone riding the full length. The estimate still uses minutes per mile. With the same stops, nearby demand and trips, the detour alone leaves riders unchanged. With 10% more likely riders nearby, either an extension or a detour takes 1,000 riders to about 1,064 before display rounding. The model cannot distinguish their effects on through riders.

**Cost per added rider, typical** divides the increase in weekday operating cost by the increase in typical weekday boardings. Both must be positive. New routes and discontinued routes have no individual comparison. The total uses the net changes across the same routes as the ridership total, including gains and losses. A selection consisting only of new routes has no baseline. A small net increase can make this ratio very sensitive to the estimate.

For example, 1,000 riders and 40 trips become 60 trips. With everything else in the estimate unchanged, typical ridership is 1,000 × (60 ÷ 40) ^ 0.65, or about 1,301.545. An extra $3,000 per weekday divided by the unrounded gain gives **$9.95** per added boarding. Dividing by the displayed gain of 300 would give $10.00.

## A new transit route

1. **The app finds similar routes.** It picks the 8 routes with counts that are closest to the new one in demand per acre and trips per day. Both are compared as ratios. Bus routes are only compared with bus routes. One-way loops are compared with other loops. If there are fewer than 3 loops, the app uses all routes and shows a warning.
2. **It estimates ridership.** It takes the median boardings per revenue hour of the similar routes. It multiplies that by the revenue hours of the new route.
3. **It sets the range.** The range runs from the lowest similar route to the highest. It always covers at least half to twice the middle estimate.
4. **You can review the similar routes.** The table lists them. If you leave one out, the next most similar route takes its place.
5. **The range is wider if there are fewer than 8.** The app multiplies the highest value and divides the lowest value by a factor. The factor is 1.1 for 6 or 7 routes, 1.15 for 5, 1.2 for 4 and 1.4 for 3. This only matters when the result goes beyond half to twice the middle. With fewer than 3 routes, there is no estimate.
6. **The app warns you if few routes are similar.** It looks at the third most similar route. The warning appears if that route has less than half, or more than twice, the demand or trips of the new one.

### How it did on existing and new routes

First, we [tested the method on 420 existing bus routes](ridership-validation.md#new-transit-routes). We removed one route at a time and estimated it as if it were new. The median error was 19%. The estimates were not consistently high or low. The range held 95% of the real counts.

We then tested 16 routes that agencies really launched. The range held 12 of them. Without the "half to twice" rule, it would have held only 8 of the 16, and 80% of the existing routes. That is why we added the rule.

### Frequency of a new transit route

For one new bus route without a weekday count and with a valid peer estimate, use **Frequency** to compare service levels. Comparing independent forecasts overstates the effect of frequency.

Each row starts from the current timetable. For trip ratios 0.5, 1, 1.5 and 2, multiply unrounded Typical boardings by the ratio raised to the project's Typical Trips elasticity. Hold the path, service span, run time and trip mix fixed. Multiply weekday revenue hours and operating cost by the ratio. Divide scaled cost by unrounded boardings and leave the cell blank at zero boardings. At 40 trips, 20 revenue hours, $2,000 and 500 boardings, doubling service gives 80 trips, 40 hours, about 785 boardings and $5.10 per rider. The comparison is calculated for display and saves no alternatives.

The [419-route comparison](../research/fixed-route-frequency.md) found a median 134% increase from separate forecasts when departures doubled. The table gives about 57% at the default elasticity of 0.65. The starting forecast retains its original error.

If you double the trips on a new route, the estimate goes up by a factor of 2.2 to 2.5. That is an elasticity of 1.1 to 1.3. If you double the trips on an existing route, the estimate goes up by a factor of 1.6.

The estimates differ because the app picks new similar routes when the frequency changes. The more frequent routes have high ridership partly because agencies put frequent service where people already ride. This is the same problem that led us to reject the higher elasticities above.

We tried four other ways to handle frequency. The ones with a lower elasticity were no more accurate overall. One of them, with an elasticity of 0.65, was much worse, with errors of 32% to 71%.

The [frequency follow-up](../research/fixed-route-frequency.md) also tested a 0.65 elasticity adjustment. It brought the median increase when trips doubled from 2.34 to 2.16 times the original estimate. Choosing comparisons by demand alone brought it to 1.57 times the original estimate and raised median error from 19% to 37%. Neither alternative met the study's adoption rules.

## What the app shows

- **Three scenarios.** They are called **Conservative**, **Typical** and **Optimistic**. They match the low end, middle and high end of the range. The app gives them equal weight so that no one scenario looks like the answer. Each one also shows the change from today and the cost per rider.
- **What Typical means.** Real ridership is above Typical about half the time and below it about half the time. Typical is not the most likely number.
- **Rounding.** Estimates for new routes have two significant digits. Estimates that start from a count have three.
- **Several routes.** The total has its own three scenarios. They are closer together than the sum of the individual scenarios, because the routes will not all do well or badly at once.
- **The table.** It lists each route, and the similar routes used for each new route.

## Known limits

- **New frequent routes can be overestimated.** Agencies usually put frequent service where people already ride. A frequent new route in a quiet area may not do as well. Matching on demand reduces this problem but does not remove it. See [Frequency of a new transit route](#frequency-of-a-new-transit-route).
- **Bus rapid transit can be underestimated.** This happens when an agency has few similar routes to compare with.
- **Boardings are not the same as new riders.** Some people will switch from other routes nearby. The app shows how many of a new route's likely riders already have transit near them.
- **Ridership takes time to grow.** According to Litman's review, new routes need one to three years to reach their full ridership.
- **Losses from deep cuts can be overestimated.** Eight routes in Pittsburgh had deep cuts. They lost fewer riders than we estimated.
- **Some cases were not tested.** These include weekends, rail, small agencies and full network redesigns. See [the full list](ridership-validation.md#what-was-not-tested).
- **Copied routes start with the original's count.** A route copied from a timetable uses the ridership of the original until you give it its own.
- **The estimate only covers the change in service.** It does not include fares, traffic, gas prices, remote work or new buildings. You can include a forecast of residents and jobs. These other factors can be large. In Pittsburgh, ridership fell much more between 2019 and 2026 than the service cuts can explain.

## What is different from version 2

| Version 2 | Version 3 |
|---|---|
| Used an elasticity of 0.6 for frequency and 0.7 for hours, and multiplied the two | Uses one elasticity for all trips, from 0.3 to 1.0. In Pittsburgh, ten routes changed their hours by more than one hour. Their elasticity was higher (1.09) than for the other 40 (0.52). Ten routes are too few to set a separate value |
| Could give an estimate without counts, from demand and fixed factors | Gives no estimate without counts |
| Added premiums for each type of service, and calibration factors | Uses neither. Similar routes from the same agency already reflect these effects |
| Had four scenarios in five tabs | Uses the existing and proposed networks from Compare |
