# Ridership: validation

We compared the [ridership method](ridership.md) with real ridership counts. This page shows how close the estimates were. It also explains what you can and cannot say about them in a report.

We ran the tests on December 23, 2026, using public data only. We calculated every table again that day with the final version of the method.

## Summary

| Question | What we tested | Result |
|---|---|---|
| How accurate is an estimate for a new route? | 420 existing bus routes, each estimated as if it were new | The median error was 19%. 94% were within a factor of 2 |
| Are the estimates usually too high or too low? | The same 420 routes | Neither. 51% were too high and 49% were too low. The total estimate was 0.99 of the total count |
| How often is the real count inside the range? | The same 420 routes | 95% of the time |
| How accurate is it for routes that agencies really launched? | 16 new routes | 12 of the 16 were within a factor of 2. The same 12 were inside the range |
| How much does ridership change when trips change? | 50 changes in Pittsburgh | The elasticity was 0.65 (0.42 to 0.88) |
| Is it the same at another agency? | 25 changes in Portland | The elasticity was 0.44 (0.38 to 0.65) |
| How often is the real count inside that range? | Both sets of changes | 60% in Pittsburgh and 68% in Portland |

These terms are used in the tables:

- **Median error.** Half of the estimates were closer to the count than this.
- **Inside the range.** The real count was between the Conservative and Optimistic scenarios.
- **Within a factor of 2.** The estimate was between half and twice the real count.

## What you can say in a report

| You can say | You should not say |
|---|---|
| The estimate is the right order of magnitude. It is based on similar routes at the same agency | The estimate is accurate to the nearest hundred riders |
| All three scenarios together: Conservative, Typical and Optimistic | The Typical scenario by itself |
| Ridership is about equally likely to be above or below Typical | Typical is the most likely number |
| The total for several routes is more reliable than the estimate for one route | The total is the sum of each route's scenarios |
| This is the effect of the service change by itself | This is what ridership will be in a certain year |

The next table shows how far real counts were from the estimates. It covers the middle 80% of the existing bus routes. For example, where the app estimated 200 to 1,000 riders, each 1,000 riders estimated turned out to be between 570 and 1,520.

| Estimated weekday riders | Bus routes | Real riders for each 1,000 estimated |
|---|---:|---:|
| Under 200 | 53 | 570 to 2,330 |
| 200 to 1,000 | 123 | 570 to 1,520 |
| 1,000 to 3,000 | 120 | 660 to 1,350 |
| 3,000 and over | 124 | 750 to 1,270 |

## Data

| | Ridership | Timetable | Bus routes tested | Median weekday riders | Median riders per revenue hour |
|---|---|---|---:|---:|---:|
| Salt Lake City | [UTA](https://maps.rideuta.com/server/rest/services/Hosted), average of September to November 2026 | Winter 2026–27 | 59 | 681 | 12.2 |
| Pittsburgh | [PRT](https://data.wprdc.org/dataset/e6c089da-43d1-439b-92fc-e500d6fb5e73), April 2026 | February 2026 | 94 | 791 | 17.8 |
| Chicago | [CTA](https://data.cityofchicago.org/resource/bynn-gwxy.csv), September 2026 | December 2026 | 124 | 3,868 | 33.2 |
| Portland | [TriMet](https://trimet.org/about/performance.htm), fall 2026 | December 2026 | 71 | 867 | 17.8 |
| Miami | [Miami-Dade](https://www.miamidade.gov/resources/transportation_publicworks/documents/rtr/2026-07-monthly-ridership-report.pdf), July 2026 | November 2026 | 72 | 1,329 | 17.7 |

- We tested every bus route that had a ridership count, weekday trips and revenue hours. We left out rail because no agency had enough rail lines to compare.
- The residents and jobs are the same data that the app uses. The estimates come from the app's own code.
- We used Salt Lake City, Pittsburgh and Chicago while we were choosing the method. **We did not use Portland or Miami.** We tested those two after the method was final.
- The data files are not in this repository. They are large, and they belong to the agencies.

## Bus count warning

A warning above 150 weekday boardings per revenue hour flagged none of the 420 matched routes. The highest rate was 84.8. The threshold leaves room for unusually productive routes. It is a check for possible unit errors. A route above it can have a valid count, and some monthly totals can fall below it.

We repeated the route and hour calculation on December 29, 2026. The route counts and the two medians above agree at the displayed precision. The busiest route by boardings often differs from the one with the highest rate.

| Agency and timetable | V3 weekday | Most boardings | Rate on that route | Highest rate route | Boardings | Revenue hours | Highest rate |
|---|---|---|---:|---|---:|---:|---:|
| [UTA](https://gtfsfeed.rideuta.com/GTFS.zip) | Jan 15, 2027 | 830X (8,557) | 33.9 | 602 | 1,520.4 | 17.93 | 84.8 |
| [PRT](https://data.wprdc.org/dataset/d0175115-c16b-48a0-b2cc-ca967b23bd40/resource/5a7d1556-8d45-4adb-b1b6-db3a7118480a/download/gtfs_2602_260417_clever.zip) | Feb 23, 2026 | 51 (6,013) | 33.1 | P1 | 5,985.9 | 104.58 | 57.2 |
| [CTA](https://www.transitchicago.com/downloads/sch_data/google_transit.zip) | Dec 16, 2026 | 53 (19,983) | 35.4 | 20 | 15,877.5 | 330.89 | 48.0 |
| [TriMet](https://developer.trimet.org/schedule/gtfs.zip) | Dec 31, 2026 | 72 (10,943) | 36.2 | FX2 | 8,501 | 233.65 | 36.4 |
| [Miami-Dade](https://www.miamidade.gov/transit/googletransit/current/google_transit.zip) | Nov 23, 2026 | 100 (14,343) | 30.2 | 2 | 2,181 | 52.90 | 41.2 |

Use the periods in the data table above. Match the agency's route number to the GTFS short name. Use `busiestDate(feed, 'weekday')` and `routeServiceDay` from V3 with the default 13% layover share. Divide the weekday count by `revenueSec / 3600` for bus routes with positive hours. Rank before display rounding.

- Average the three WKD values from [UTA's route table](https://maps.rideuta.com/server/rest/services/Hosted/UTA_ROUTE_LEVEL_BOARDINGS/FeatureServer/0). Regular and UTA Rapid reproduce the earlier 59-route sample. Adding 20 matched express, ski and deviation routes did not change the maximum.
- Use WEEKDAY and Avg_Riders for Pittsburgh and avg_weekday_rides for Chicago. For [TriMet's fall passenger census](https://trimet.org/about/pdf/census/2026fall/route_stop_level_passenger_census_report_weekday.pdf), add the Ons at every stop in both directions. For Miami use the July weekday column on pages 9 to 11 and include route 601 on page 15.
- No rate was available for UTA 667, PRT 53 and 99E/N/S/W, CTA 19, 128, 130 and 1001, or Miami 132. Miami's named shuttles were outside the numbered route match. Timetable dates differ from count dates. Seasonal shuttles such as UTA 602 can be especially sensitive to that difference. The live feeds change over time.

## New transit routes

### Existing bus routes, estimated as if they were new

We removed one route at a time. Then we estimated its ridership from the other routes at the same agency.

| | Bus routes | Median error | Within a factor of 1.25 | Within a factor of 1.5 | Within a factor of 2 | Inside the range |
|---|---:|---:|---:|---:|---:|---:|
| Salt Lake City | 59 | 29% | 41% | 68% | 90% | 92% |
| Pittsburgh | 94 | 20% | 56% | 82% | 95% | 96% |
| Chicago | 124 | 11% | 77% | 91% | 99% | 99% |
| Portland | 71 | 26% | 42% | 70% | 93% | 94% |
| Miami | 72 | 24% | 47% | 75% | 89% | 93% |
| **All** | **420** | **19%** | **56%** | **80%** | **94%** | **95%** |

Portland and Miami had no part in choosing the method. Their results were about as good as the others. Together they had a median error of 25%. 91% were within a factor of 2, and 94% were inside the range.

### Compared with a simpler method

A simpler method would use one rate for the whole agency. We took the agency's median riders per revenue hour and multiplied it by each route's revenue hours.

| | Median error, our method | Median error, one rate | Within a factor of 2, our method | Within a factor of 2, one rate |
|---|---:|---:|---:|---:|
| Salt Lake City | 29% | 35% | 90% | 80% |
| Pittsburgh | 20% | 31% | 95% | 89% |
| Chicago | 11% | 18% | 99% | 93% |
| Portland | 26% | 33% | 93% | 87% |
| Miami | 24% | 28% | 89% | 88% |
| All | 19% | 27% | 94% | 88% |

Revenue hours alone explain most of a route's ridership. Comparing similar routes adds more detail. It shows which routes carry more or fewer riders than their hours suggest.

### By size

| Weekday riders | Bus routes | Median error | Within a factor of 2 | Inside the range | Median estimate ÷ count |
|---|---:|---:|---:|---:|---:|
| Under 200 | 54 | 41% | 76% | 81% | 1.23 |
| 200 to 1,000 | 124 | 25% | 94% | 95% | 1.09 |
| 1,000 to 3,000 | 125 | 18% | 97% | 98% | 1.00 |
| 3,000 and over | 117 | 11% | 100% | 100% | 0.96 |

### Too high or too low

| | Bus routes | Too high | Too low | Total estimate ÷ total count | Estimate ÷ count, middle 80% of routes |
|---|---:|---:|---:|---:|---:|
| Salt Lake City | 59 | 49% | 51% | 0.88 | 0.63 to 1.75 |
| Pittsburgh | 94 | 49% | 51% | 0.96 | 0.70 to 1.52 |
| Chicago | 124 | 53% | 47% | 1.01 | 0.84 to 1.40 |
| Portland | 71 | 55% | 45% | 0.97 | 0.63 to 1.71 |
| Miami | 72 | 49% | 51% | 0.99 | 0.67 to 1.65 |
| All | 420 | 51% | 49% | 0.99 | 0.69 to 1.55 |

- **A correction factor would not help.** The errors go in both directions.
- **Very quiet routes tend to be overestimated, and very busy routes tend to be underestimated.** Each estimate is pulled toward the middle of the similar routes. You cannot correct for this, because you do not know the real ridership in advance. When we grouped routes by their estimate, 49% to 53% were too high in every group.

### Several routes at once

We picked groups of bus routes at random from each agency. We removed each group together and estimated it from the routes that were left. We did this 400 times. The results are for the total of each group.

| | Groups of 3: total estimate ÷ total count | Inside the range | A quarter of the routes: total estimate ÷ total count | Inside the range |
|---|---:|---:|---:|---:|
| Salt Lake City | 0.65 to 1.26 | 96% | 0.72 to 1.03 | 92% |
| Pittsburgh | 0.77 to 1.27 | 99% | 0.87 to 1.07 | 99% |
| Chicago | 0.89 to 1.15 | 100% | 0.97 to 1.06 | 100% |
| Portland | 0.75 to 1.35 | 99% | 0.82 to 1.10 | 99% |
| Miami | 0.79 to 1.31 | 96% | 0.88 to 1.09 | 99% |

The totals cover the middle 80% of the groups. The app's range is wider than existing routes need. We made it that wide because new routes are harder to predict.

### Transit routes that were launched

The tests above use routes that have been running for years. Those routes are easier to estimate than new ones. For a harder test, we found 16 routes that agencies had launched. They first appear in the counts of Salt Lake City since 2018, Portland since 2022 and Chicago in 2016. Some of them replaced an earlier route. We compared each one only with routes that were already running.

| | | Weekday riders | Conservative | Typical | Optimistic | Typical ÷ count | Inside the range |
|---|---|---:|---:|---:|---:|---:|---|
| Salt Lake City | 830X Utah Valley Express, bus rapid transit | 8,557 | 2,512 | 5,024 | 10,048 | 0.59 | Yes |
| Portland | FX2 Division, bus rapid transit | 8,501 | 3,333 | 6,666 | 13,332 | 0.78 | Yes |
| Salt Lake City | 603X Ogden Express, bus rapid transit | 4,484 | 1,370 | 2,740 | 5,480 | 0.61 | Yes |
| Salt Lake City | 1 South Temple | 2,973 | 1,438 | 2,877 | 5,754 | 0.97 | Yes |
| Salt Lake City | 602 Wildcat Shuttle, campus | 1,520 | 81 | 224 | 448 | 0.15 | **No, above** |
| Salt Lake City | 50X Mid-Valley Connector, bus rapid transit | 1,448 | 899 | 1,798 | 3,596 | 1.24 | Yes |
| Salt Lake City | 4 400 South | 1,441 | 580 | 1,159 | 2,318 | 0.80 | Yes |
| Portland | 40 Tacoma/Swan Island | 1,270 | 980 | 1,961 | 3,922 | 1.54 | Yes |
| Portland | 86 148th Ave | 708 | 430 | 859 | 1,719 | 1.21 | Yes |
| Chicago | 31 31st | 582 | 275 | 550 | 1,100 | 0.94 | Yes |
| Salt Lake City | 823 Springville/Spanish Fork | 507 | 253 | 602 | 1,204 | 1.19 | Yes |
| Salt Lake City | 417 North Redwood Rd | 497 | 359 | 734 | 1,468 | 1.48 | Yes |
| Salt Lake City | 126 12600 South | 264 | 176 | 352 | 705 | 1.34 | Yes |
| Salt Lake City | 871 Tech Corridor Rail Connector | 112 | 125 | 250 | 501 | 2.24 | **No, below** |
| Salt Lake City | 219 South Redwood Rd | 99 | 137 | 273 | 546 | 2.77 | **No, below** |
| Salt Lake City | 601 Ogden Trolley | 83 | 139 | 278 | 556 | 3.35 | **No, below** |

- 9 of the 16 were within a factor of 1.5, and 12 were within a factor of 2. With one rate for the whole agency, only 8 would be within a factor of 2.
- **Why the range is at least half to twice the middle.** The similar routes alone held 8 of these 16 routes. They held 80% of the existing routes. We added the "half to twice" rule after we saw these results. For that reason, the 12 out of 16 is not an independent test of the rule.
- **Several launches as one proposal.** The 12 routes in Salt Lake City carried 21,984 riders. The estimate for all 12 together is 16,300 (12,900 to 23,200). The 3 routes in Portland carried 10,479 riders. The estimate is 9,500 (6,000 to 16,500).

### How the range is set

The first range runs from the lowest similar route to the highest. The app then widens it to at least half to twice the middle. This table shows how often each range held the real count.

| | Bus routes | Similar routes only | With the "half to twice" rule |
|---|---:|---:|---:|
| Salt Lake City | 59 | 83% | 92% |
| Pittsburgh | 94 | 76% | 96% |
| Chicago | 124 | 81% | 99% |
| Portland | 71 | 77% | 94% |
| Miami | 72 | 85% | 93% |
| All | 420 | 80% | 95% |
| Launched | 16 | 50% | 75% |

In theory, the lowest and highest of 8 similar routes should hold a ninth route 78% of the time. This is true at any agency. Our result of 80% is close to that, so this part of the method is not tuned to these five agencies.

## Transit routes that change

### Pittsburgh

We used eight [old timetables](https://data.wprdc.org/dataset/d0175115-c16b-48a0-b2cc-ca967b23bd40) from 2017 to 2026 and the ridership counts for April and May. We looked for bus routes with at least 100 riders whose weekday trips changed by 15% or more. We compared each one with the bus routes that did not change over the same period.

| | Cases | Elasticity | 95% range from resampling | Median error, Typical | Median error if you assume no change |
|---|---:|---:|---:|---:|---:|
| Within a year | 50 | 0.65 | 0.42 to 0.88 | 7% | 16% |
| More trips | 13 | 0.63 | | | |
| Fewer trips | 37 | 0.66 | | | |
| Changed by 30% or more | 20 | 0.66 | 0.38 to 0.97 | 11% | 28% |
| Over two or more years | 88 | 0.58 | 0.42 to 0.73 | 12% | 19% |

The next table shows how often the real count was inside the range. The bold row is the range that the app uses.

Ridership also changes on routes where the service stays the same. For 80% of those routes, the change in a year was between −8% and +10%. The columns marked "with normal variation" allow for this. The app's range does not.

| Range of the elasticity | Within a year | Within a year, with normal variation | Two or more years | Two or more years, with normal variation |
|---|---:|---:|---:|---:|
| 0.5 to 0.8, as published | 32% | 58% | 20% | 41% |
| **0.3 to 1.0** | **60%** | **66%** | **41%** | **53%** |
| 0.1 to 1.2 | 74% | 82% | 66% | 73% |

This table shows the changes within a year by size. A value of 0.80 means 80% of what it was before.

| Change in trips | Cases | Trips after ÷ before | Riders after ÷ before | Typical estimate ÷ riders before | Inside the range |
|---|---:|---:|---:|---:|---:|
| 15% to 30% fewer | 29 | 0.80 | 0.87 | 0.86 | 59% |
| Over 30% fewer | 8 | 0.61 | 0.84 | 0.73 | 25% |
| 15% to 50% more | 12 | 1.24 | 1.18 | 1.15 | 83% |
| Over 50% more | 1 | 2.00 | 1.51 | 1.57 | 1 of 1 |

**Routes with deep cuts lost fewer riders than we estimated.** Eight cases are not enough to set a separate elasticity. They do suggest that the app may overstate the losses from a deep cut.

### Portland

We used TriMet's [route reports](https://trimet.org/about/performance.htm) from 2022 to 2024. These reports do not list trips, so we used the change in revenue hours.

| Changed by | Cases | Elasticity | 95% range from resampling | Inside the range | Median error, Typical | Median error if you assume no change |
|---|---:|---:|---:|---:|---:|---:|
| 5% or more | 55 | 0.43 | 0.38 to 0.62 | 45% | 6% | 8% |
| 10% or more | 25 | 0.44 | 0.38 to 0.65 | 68% | 9% | 19% |
| 15% or more | 19 | 0.43 | 0.38 to 0.63 | 68% | 11% | 22% |

For small service changes, the app's range is too narrow. Ridership normally varies by more than that from year to year.

### Too high or too low

| | Cases | Typical too high | Typical too low |
|---|---:|---:|---:|
| Pittsburgh, within a year | 50 | 22 | 28 |
| Pittsburgh, two or more years | 88 | 37 | 51 |
| Portland, 10% or more | 25 | 17 | 8 |

## Other methods we tried

We tried these methods and did not use them.

| Method | Result |
|---|---|
| Find similar routes by demand per acre only, or by trips only | Worse than using both |
| Find similar routes by residents and jobs nearby, or by the route score | Worse than demand per acre |
| Compare with all other routes instead of 8 | The errors were 34%, 26% and 17% in Salt Lake City, Pittsburgh and Chicago. With 8 routes they were 27%, 19% and 13% |
| Compare with 3 or 5 similar routes, without a wider range | The range held 48% and 66% |
| Find similar routes by demand only, and multiply by revenue hours | Errors were 2 to 17 points larger, except in Salt Lake City, where they were the same |
| The same, with an elasticity of 0.65 for the trips | Errors were 32% to 71%, compared with 12% to 36% |
| Use the app's similar routes, with an elasticity of 0.65 for the difference in trips | The same for existing routes. 11 of the 16 launches were within a factor of 2, compared with 12 |
| Give trips a quarter of the weight of demand, with an elasticity of 0.65 | No better overall. One agency improved, and four were worse or the same. 10 of the 16 launches were within a factor of 2, compared with 12 |
| Apply a correction factor | There was no consistent error to correct |
| Use the elasticities from studies that compare different routes, 1.2 to 1.5 | These are too high, because agencies run more trips where more people ride. The estimate for a new route still has this problem when you double its trips. See [the method](ridership.md#frequency-of-a-new-transit-route) |

We tested the first four methods on three agencies. For those tests we used a simpler version of the app's method, which counted people near the route's path instead of near its stops.

We tested the next four on all five agencies. For those four, errors are measured so that high and low estimates count equally. An estimate of half the real count is a 100% error, the same as an estimate of twice the count.

## What was not tested

- **Rail, weekends, and agencies with only a few bus routes.**
- **A full network redesign.** This would need the timetable and ridership counts from before and after.
- **Changes of path.** The app assumes that ridership follows the number of likely riders near the stops, with the same elasticities of 0.3 to 1.0. We did not test this.
- **Faster or slower trips.** The app uses published values. The Pittsburgh data were not strong enough to test them.
- **Small cities.** The smallest of the five agencies has 59 bus routes with counts.
- **Counts and timetables from the same month.** In Miami and Chicago they are a few months apart. If a route changed in between, its error looks larger than it really was.

## How to repeat the test

These steps are for a developer.

1. Get an agency's timetable and its weekday ridership by route. Both should be from the same season.
2. Add both to a project and open Ridership. The app's worker calculates the trips, hours, demand per acre and type of each route.
3. For each bus route, call `peersOf` with all the other routes. Then call `fromPeers` with the route's hours. Both functions are in `src/engines/ridership.ts`. Compare the result with the count.
4. For launched routes, remove every launched route from the similar routes.
5. For service changes, compare the same month in two different years. First remove the median change of the routes whose trips changed by less than 5%. Then fit the logarithm of riders to the logarithm of trips, with the line passing through zero.

The test in `test/ridership.test.ts` will fail if someone changes the method by accident.
