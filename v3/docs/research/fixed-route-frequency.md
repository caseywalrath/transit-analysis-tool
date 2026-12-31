# How new-route ridership estimates respond to frequency

**Decision. Keep V3's current new-route method and its warning against using it to choose a frequency.** Doubling trips on an otherwise identical bus route more than doubled the estimate in 349 of 419 cases. Adjusting for differences in frequency between routes improved that response too little. Choosing similar routes by surrounding demand alone achieved the intended frequency response but raised the median error from 18.7% to 36.9%.

## Baseline reproduction

We ran the V3 ridership worker using public weekday boarding counts and the timetable seasons in the original study. We held out one bus route at a time and estimated it from the other bus routes at that agency. For launches, we removed all named launches at that agency from the routes available for comparison. We reproduced all 16 observed counts and Typical estimates at the published whole-boarding precision. The same 12 launches were within a factor of two, and the same 12 fell inside the scenario range. [Original validation](../methods/ridership-validation.md#transit-routes-that-were-launched)

The existing-route comparison found 419 eligible routes, one fewer than the published study. It reproduced the published rounding of 19% median error and 94% within a factor of two. The range covered 400 of 419 routes. For the four agencies outside Miami, the route counts, median errors, shares within a factor of two, and range coverage matched at the published precision. In Miami, the reconstruction found 71 eligible routes and 22.5% median error, compared with the published 72 routes and 24% error. Route 132 has a weekday count but no matching weekday route in the November feed. The July report shows weekend counts for Route 338 and leaves its weekday column blank. The original route roster is unavailable, so we could not identify which row accounts for the difference. [Miami-Dade July report, pp. 10–11](https://www.miamidade.gov/resources/transportation_publicworks/documents/rtr/2026-07-monthly-ridership-report.pdf#page=10)

## Comparison design

1. **Current.** Choose up to eight same-agency routes using demand per acre and weekday trips. Multiply their median boardings per revenue hour by the proposed revenue hours.
2. **Adjusted.** Use the same peer selection in each scenario. Adjust each comparison route's boardings per revenue hour by (proposed trips ÷ comparison trips) raised to the power −0.35. With the same run time per trip and a fixed set of comparison routes, this is equivalent to a ridership elasticity of 0.65. The comparison routes can still change as frequency changes.
3. **Demand only.** Choose comparisons by demand per acre and apply the same rate adjustment. Keep V3's rules for comparing modes and one-way loops. Frequency no longer changes which routes are chosen, so the estimate always follows the 0.65 elasticity when trips and hours change in proportion.

We specified the demand-only comparison before running the alternatives. All three approaches use the same route data and scenario range rules. The same route design gives the same result regardless of edit history. For the doubling test, we doubled weekday trips and revenue hours with coverage and run time per trip held fixed. The experiment measures the model's response to more service under those assumptions. Research on observed frequency changes supports an elasticity below one on average, with substantial variation by context. [TCRP Report 95, Chapter 9](https://www.trb.org/publications/tcrp/tcrp_rpt_95c9.pdf#page=15)

## Results for existing routes

Each method column shows the **median absolute percentage error**, the **share within a factor of two**, and the **median increase when weekday trips double**. Percentage error divides the absolute difference by the observed count. The factor-of-two measure gives equal weight to overestimates and underestimates on a ratio scale.

| Agency | Routes | Current | Adjusted | Demand only |
| --- | ---: | ---: | ---: | ---: |
| UTA | 59 | 28.7% / 89.8% / 2.47× | 27.0% / 84.7% / 2.34× | 35.1% / 76.3% / 1.57× |
| PRT | 94 | 20.0% / 94.7% / 2.38× | 19.0% / 92.6% / 2.25× | 51.2% / 62.8% / 1.57× |
| CTA | 124 | 11.2% / 99.2% / 2.17× | 10.5% / 97.6% / 2.04× | 25.5% / 83.9% / 1.57× |
| TriMet | 71 | 25.6% / 93.0% / 2.25× | 26.6% / 93.0% / 2.14× | 42.3% / 74.6% / 1.57× |
| Miami-Dade | 71 | 22.5% / 88.7% / 2.44× | 21.6% / 91.5% / 2.28× | 39.3% / 80.3% / 1.57× |
| **All** | **419** | **18.7% / 94.0% / 2.34×** | **18.7% / 92.8% / 2.16×** | **36.9% / 75.9% / 1.57×** |

## Results for launches

Each method column shows the same three measures. The second measure is a count because the launch sample is small.

| Agency | Current | Adjusted | Demand only |
| --- | ---: | ---: | ---: |
| UTA | 40.1% / 8 of 12 / 2.38× | 48.3% / 7 of 12 / 2.19× | 61.3% / 6 of 12 / 1.57× |
| CTA | 5.5% / 1 of 1 / 3.12× | 7.3% / 1 of 1 / 2.66× | 156.2% / 0 of 1 / 1.57× |
| TriMet | 21.6% / 3 of 3 / 2.59× | 25.6% / 3 of 3 / 2.54× | 42.3% / 3 of 3 / 1.57× |
| **All** | **36.3% / 12 of 16 / 2.39×** | **39.6% / 11 of 16 / 2.26×** | **61.3% / 9 of 16 / 1.57×** |

Typical weekday boarding estimates by route are rounded here. The comparisons above use unrounded estimates and counts.

| Route | Observed | Current | Adjusted | Demand only |
| --- | ---: | ---: | ---: | ---: |
| UTA 830X | 8,557 | 5,024 | 3,814 | 1,795 |
| TriMet FX2 | 8,501 | 6,666 | 6,322 | 4,902 |
| UTA 603X | 4,484 | 2,740 | 2,259 | 1,361 |
| UTA 1 | 2,973 | 2,877 | 2,642 | 2,642 |
| UTA 602 | 1,520 | 224 | 191 | 91 |
| UTA 50X | 1,448 | 1,798 | 1,786 | 1,010 |
| UTA 4 | 1,441 | 1,159 | 1,265 | 1,265 |
| TriMet 40 | 1,270 | 1,961 | 2,017 | 2,394 |
| TriMet 86 | 708 | 859 | 857 | 683 |
| CTA 31 | 582 | 550 | 624 | 1,491 |
| UTA 823 | 507 | 602 | 585 | 391 |
| UTA 417 | 497 | 734 | 730 | 759 |
| UTA 126 | 264 | 352 | 348 | 339 |
| UTA 871 | 112 | 250 | 293 | 441 |
| UTA 219 | 99 | 273 | 270 | 270 |
| UTA 601 | 83 | 278 | 315 | 449 |

## Why the method stays

The plan requires an alternative to bring the pooled median doubling factor at least halfway toward 1.6, add no more than one percentage point of median error overall or three points at any agency, and keep at least 11 launches within a factor of two.

- **Adjusted met the accuracy requirements.** Its pooled median doubling factor fell from 2.34× to 2.16×, about a quarter of the way toward 1.6×. The halfway threshold was 1.97×. Comparing the closest routes still pulls higher-frequency designs toward routes with higher observed productivity.
- **Demand only met the frequency requirement.** Its doubling factor was 1.57×. Median error rose by 18.2 points overall and by more than three points at every agency. Nine launches remained within a factor of two.

The current method can support an order-of-magnitude comparison with similar routes for a proposed service plan. Use all three scenarios and review the comparison routes. Twelve of the 16 launches are in Utah, several replaced existing service, and the counts are from the published observation periods. The sample cannot separate new riders from riders who moved from another route or measure demand as a route first ramps up. The existing-route sample also says little about small agencies or unusually low-frequency service. V3's existing-route elasticity remains a separate calculation for routes that already have counts.

## Sources and repeat instructions

The route inputs store the public boarding figure, day trips, revenue hours, demand per acre, and whether the route is a loop or a launch case. The snapshot includes dates and SHA-256 hashes for the original timetable ZIPs and count files. V3 used 2024 American Community Survey block-group estimates, 2020 Census blocks, the app's 2024 LODES workplace counts, and its default quarter-mile straight-line distance from bus stops. The worker used the busiest dated service for each day type in each feed and the app's default costing settings. [Route input snapshot](fixed-route-frequency-inputs.json) · [V3 ridership worker](../../src/data/ridership.ts) · [V3 forecast functions](../../src/engines/ridership.ts)

| Agency | Boarding counts | Weekday timetable |
| --- | --- | --- |
| UTA | September–November 2026. Average of weekday values by public route number. The 59 regular and rapid buses reproduce the published sample size and median count. The reconstruction excludes agency-coded route deviations, express buses, and ski buses. | January 15, 2027. [UTA counts](https://maps.rideuta.com/server/rest/services/Hosted/UTA_ROUTE_LEVEL_BOARDINGS/FeatureServer/0) · [UTA timetable archive](https://www.transit.land/data/feeds/f-9x0-uta) |
| PRT | April 2026 weekday bus averages. | February 23, 2026. [PRT counts](https://data.wprdc.org/dataset/prt-monthly-average-ridership-by-route) · [GTFS archive](https://data.wprdc.org/en/dataset/gtfs-archive) |
| CTA | September 2026 weekday bus averages. | December 16, 2026. [CTA counts](https://data.cityofchicago.org/Transportation/CTA-Ridership-Bus-Routes-Monthly-Day-Type-Averages/bynn-gwxy) · [GTFS source](https://www.transitchicago.com/developers/gtfs/) |
| TriMet | Fall 2026 weekday boardings summed across stop records in both directions. | December 31, 2026. [Passenger Census](https://trimet.org/about/pdf/census/2026fall/route_stop_level_passenger_census_report_weekday.pdf) · [GTFS source](https://developer.trimet.org/GTFS.shtml) |
| Miami-Dade | July 2026 weekday bus averages, pp. 9–11. | November 23, 2026. [July report](https://www.miamidade.gov/resources/transportation_publicworks/documents/rtr/2026-07-monthly-ridership-report.pdf#page=9) · [GTFS source](https://www.miamidade.gov/global/transportation/open-data-feeds.page) |

Run the study from the repository root with Node 24 or later. It uses V3's peer selection and range calculation, checks the reconstructed baseline first, and prints the comparison and decision criteria. The saved inputs make the checks independent of changes to the upstream feeds or Census downloads.

```sh
node v3/docs/research/fixed-route-frequency.mjs
```
