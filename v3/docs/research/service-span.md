# Should V3 count early and late bus trips differently?

**Decision. Keep equal trip weights for weekday ridership forecasts.** Early and late trips generally carry fewer riders than midday trips in the agencies we reviewed. In Pittsburgh, both discounts tested made forecasts worse in the 29 cases where early or late departures changed. The current forecast had 4.2% median error on those cases. The two alternatives had errors of 5.6% and 5.9%.

## Reproducing the Pittsburgh benchmark

We used Pittsburgh Regional Transit's public monthly weekday bus counts and eight archived spring GTFS feeds from 2017 through 2026. Each comparison is between consecutive years with available schedules. We averaged the published April and May weekday counts when both were available and used April for 2026. We used the most common April weekday service pattern in each feed, taking the first date when it ran. We kept routes that began with at least 100 boardings per weekday. For each year pair, we divided the observed ridership ratios by the median ratio for routes that carried at least 100 weekday boardings in both years and changed their trips by less than 5%. That removes the common change for the comparison period. [PRT weekday counts](https://data.wprdc.org/dataset/prt-monthly-average-ridership-by-route) · [PRT GTFS archive](https://data.wprdc.org/en/dataset/gtfs-archive) · [V3 ridership validation](../methods/ridership-validation.md#pittsburgh)

Using the same factor of 1.15 for increases and decreases reproduced the published 50 cases, including 13 increases and 37 cuts. This means the later schedule had to run at least 1.15 times as many trips or at most 1 ÷ 1.15 as many. The latter is a cut of about 13%. Reading the published “15%” as a change measured from the before schedule in both directions returned 46 cases. We report both for the early and late result.

| Group | Cases | Fitted elasticity |
| --- | ---: | ---: |
| All | 50 | 0.65 |
| Span changed by more than one hour | 10 | 1.09 |
| Span changed by one hour or less | 40 | 0.52 |

We fit the log of boardings after the period adjustment to the log change in trips, with the line through zero. Span is the time from the first departure to the last arrival, across both directions and all variants. The reconstructed current forecast also reproduced the published 7% rounded median error and 60% scenario range coverage. Assuming no change yielded 16% median error.

## What changed in the ten routes with large span changes

The two time columns show the change in the first departure and last arrival, in minutes. Positive values mean later. The trip counts are changes in departures before 6 a.m. and from 9 p.m. onward, including after midnight on the same service day.

| Route | Years | First departure | Last arrival | All trips | Before 6 a.m. | From 9 p.m. |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 68 | 2017–2018 | +557 | −1 | −9 | 0 | 0 |
| P78 | 2017–2018 | 0 | +127 | +14 | 0 | 0 |
| 29 | 2018–2019 | −31 | +234 | +8 | +1 | +3 |
| P68 | 2018–2019 | 0 | +265 | +8 | 0 | +3 |
| G3 | 2022–2023 | +58 | −45 | −4 | −2 | 0 |
| 79 | 2023–2024 | +88 | −11 | −29 | −3 | −6 |
| 89 | 2023–2024 | −30 | +56 | −6 | 0 | +2 |
| 2 | 2024–2025 | 0 | −180 | −6 | 0 | −6 |
| 69 | 2024–2025 | −60 | +80 | +9 | +3 | +6 |
| O12 | 2025–2026 | +9 | −61 | −7 | 0 | 0 |

Seven of the ten changed departures in either of those clock periods. Route 2 lost six trips, all after 9 p.m. Route 89 gained two late trips while losing six trips overall. Route 79 combined cuts at the early and late ends with major daytime reductions. Its average scheduled running time per trip also rose from 24 to 32 minutes. Route O12 had no stop IDs in common across the two feeds. That can reflect changes to the feed or the stops served, so we did not treat O12 as an isolated change to the operating span.

Route 68 had the largest influence on the fit. Its first departure moved almost nine and a half hours later, but it lost no trips before 6 a.m. or after 9 p.m. Its 9 removed trips were outside those clock periods. Removing that one case lowers the fitted elasticity for large span changes from 1.09 to 0.71. The ten cases mix timing, frequency, and other changes. They are a weak basis for a separate span elasticity.

## Evidence for the test weights

We compared boardings per bus trip with midday on the same route. The Boston and Vancouver columns report the median of route-level ratios, using routes with service in both periods. For Boston, we summed weekday stop boardings by route, variant, direction, and start time to get boardings per trip. For Vancouver, we used the published boardings-per-trip field. Pace Route 307 is a single-corridor check. Its values come from the reported directional hourly averages, giving each hour and direction equal weight. That gives a check on the size of the difference on one corridor. [MBTA public trip data](https://www.arcgis.com/home/item.html?id=8daf4a33925a4df59183f860826d29ee) · [TransLink seasonal bus data](https://www.translink.ca/-/media/translink/documents/plans-and-projects/managing-the-transit-network/tspr/csv-data/2024/tspr2024_bus_yearlinedaytypeseasontimerange.csv) · [TransLink period definitions](https://www.translink.ca/-/media/translink/documents/plans-and-projects/managing-the-transit-network/tspr/tspr_2019_bus_seabus_handydart_definitions.pdf#page=9) · [Pace Route 307, Figure 6-9](https://www.pacebus.com/sites/default/files/2026-11/5830-RPT-HarlemPD_ExistingConditions-Cleanversion.pdf#page=73)

| Period | MBTA, fall 2025 | TransLink, fall 2024 | Pace Route 307, October 2025 |
| --- | ---: | ---: | ---: |
| 4–6 a.m. | 0.51 (114 routes) | 0.59 (148 routes) | 0.62 (5 a.m. only) |
| 9 a.m.–3 p.m. | 1.00 (142 routes) | 1.00 (180 routes) | 1.00 |
| 6–9 p.m. | 0.75 (139 routes) | 0.78 (179 routes) | 0.63 |
| 9 p.m.–midnight | 0.44 (99 routes) | 0.53 (156 routes) | 0.48 |

In the MBTA's fall 2019 data, the early and late ratios were 0.70 and 0.54. In fall 2024 they were 0.51 and 0.49. The size of the difference varies even within the same agency. [MBTA public trip data](https://www.arcgis.com/home/item.html?id=8daf4a33925a4df59183f860826d29ee)

Pace also reported about 10 boardings per trip in the late evening and 30–40 through much of the day on Route 250. These comparisons describe which buses people boarded. They cannot measure how much ridership an agency gains or loses by adding or removing a trip. A last trip home can make an earlier outbound trip possible. Agencies also choose where to run early and late service, and removing the last bus can affect a whole corridor. The TRB review distinguishes changes in service hours from changes in frequency and notes the difficulty of isolating them. [Pace Dempster study, Figure 3.6](https://www.pacebus.com/sites/default/files/2020-06/TR_PMO_DEMP_ProjectDefinition%20Small-compressed.pdf#page=55) · [TCRP Report 95, Chapter 9](https://www.trb.org/publications/tcrp/tcrp_rpt_95c9.pdf#page=24)

We used the agency evidence to set two test curves before looking at the forecast errors. The stronger discount gives a trip half weight at 4 a.m., 0.55 at 5 a.m., full weight from 7 a.m. to 6 p.m., 0.75 at 7:30 p.m., and half weight from 10:30 p.m. through the end of the service day. The weight changes linearly between those points. Trips before 4 a.m. have half weight. The milder curve applies half of each discount. A trip after midnight keeps its GTFS service day. Both curves use the same 0.3, 0.65, and 1.0 elasticities as the current forecast. Unchanged schedules reproduce the observed count. The trial changes the trip ratio for existing routes only.

## Forecast comparison

Each method column gives the median absolute percentage error and the number of cases covered by the scenario range. Errors compare the forecast with the observed count after removing the common change on routes with stable service. Every case is evaluated with the same underlying schedule and ridership counts.

| Group | Cases | Current | Stronger discount | Milder discount |
| --- | ---: | ---: | ---: | ---: |
| All changes | 50 | 6.9% / 30 of 50 | 7.5% / 25 of 50 | 6.4% / 25 of 50 |
| Early or late departures changed | 29 | 4.2% / 20 of 29 | 5.6% / 16 of 29 | 5.9% / 16 of 29 |
| Span changed by more than an hour | 10 | 3.9% / 6 of 10 | 8.0% / 3 of 10 | 5.9% / 3 of 10 |
| Span changed by an hour or less | 40 | 7.1% / 24 of 40 | 6.4% / 22 of 40 | 6.5% / 22 of 40 |
| Early or late departures changed, using a 15% cutoff measured from the before schedule | 26 | 5.5% / 17 of 26 | 5.9% / 14 of 26 | 6.1% / 14 of 26 |

The adoption rule required median error to stay the same or improve overall and to improve on routes with a change in early or late trips. The stronger discount failed both requirements. The milder discount lowered overall median error from 6.9% to 6.4%, while increasing it from 4.2% to 5.9% in the group it was designed to help. The current method also covered more observed counts with its scenario range. Both discounts performed worse in the early and late group using the narrower 46-case definition as well.

The sample includes one agency, only ten large changes in span, and no control for simultaneous changes in route patterns or competing service. The evidence favors the current method for these Pittsburgh cases. The marginal effect of an early or late trip remains uncertain.

## Repeat the comparison

Run this command from the repository root with Node 24 or later. It uses dated timetable inputs and the app's existing elasticity calculation. The saved inputs include each sampled route's day of departures, span, counts, period adjustment, and raw source hashes. The script checks the published baseline, confirms that identical schedules reproduce the baseline count, and checks the example where adding four 11 p.m. trips to 40 daytime trips gives 1,064 riders today and 1,032 with the stronger discount. [Study inputs](service-span-inputs.json) · [GTFS service-day trip extraction](../../src/engines/gtfs/trips.ts) · [V3 ridership calculation](../../src/engines/ridership.ts)

```sh
node v3/docs/research/service-span.mjs
```
