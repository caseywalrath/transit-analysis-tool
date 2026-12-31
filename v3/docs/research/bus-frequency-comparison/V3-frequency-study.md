# How V3 should forecast ridership when bus frequency changes

> **[Plan for review](../../plans/forecast-implementation.md).** Use the current timetable and project elasticity in a read-only table. The plan drops saved references, named alternatives and schedules. The experiments below retain their original reference designs. In the companion study Limited and Flexible correspond to Short detours and Long detours with the pickup restriction removed. Replay the calculations with [saved inputs and scripts](README.md). Rebuilding historical worker inputs from scratch requires external archives and demographic data.

**Model recommendation for agency planning · December 30, 2026**
Scope includes weekday fixed-route bus service in V3. This is a research recommendation. The live model is unchanged.

## Decision

**Use the agency’s counted routes to estimate the starting market once. Use a 0.65 trip elasticity to compare timetables for the same proposed route.** Keep V3’s existing method for routes with observed boardings. Add a linked frequency comparison to the new-route result. Keep the stand-alone estimate for a single service plan.

That distinction matters for budgeting. Suppose the agency’s reference plan is a bus every 30 minutes with an estimated 500 weekday boardings. Assume the same span, path, travel time, cost per hour and service pattern. The example ignores rounding of departures at the ends of the day.

| Headway | Relative service hours | Typical boardings | Change from 30 min | Boardings per hour relative to reference | Cost per boarding relative to reference |
|---|---:|---:|---:|---:|---:|
| 60 min | 0.50 | 319 | −181 | 127% | 78% |
| 30 min | 1.00 | 500 | — | 100% | 100% |
| 20 min | 1.50 | 651 | +151 | 87% | 115% |
| 15 min | 2.00 | 785 | +285 | 78% | 127% |

The extra service from 30 to 20 minutes and from 20 to 15 minutes costs the same in this example. The first increment adds about 151 boardings and the second adds about 134. **A constant elasticity below one already gives diminishing returns.** An agency may still prefer the more frequent alternative for shorter waits, reliability, connections, access or crowding relief.

The 16 launch examples in the generated test-out.json compare separate peer estimates with changes from one timetable. Only the starting timetable has observed boardings.

## Why the two jobs need different calculations

A route with buses every 10 minutes usually serves a different market from one with hourly service. Frequency conveys information about that market, including factors the Census cannot capture. V3 uses that information when it finds up to eight routes with similar demand per acre and weekday service. It multiplies their median boardings per revenue hour by the proposed hours. That works reasonably well for a single plan.

Change just the timetable and the comparison routes can change, too. The app can effectively award the corridor a stronger market because the planner scheduled more buses. In 419 tests, adding one departure actually **reduced** the estimate eight times. Doubling service produced a median 2.345 times the boardings and higher productivity in 349 cases. This is about 17% more boardings per hour, not twice the efficiency. Simply applying an elasticity after reselecting peers still produced a median 2.16 times the boardings.

This distinction is well established in the literature.

- [Berrebi, Joshi and Watkins, *On bus ridership and frequency*, 2021, Tables 5–7](https://escholarship.org/content/qt0md2m7r3/qt0md2m7r3_noSplash_882e0947a04cefb8d875063e4935b0e8.pdf) found elasticities of 1.21–1.50 across different route segments and 0.66–0.78 when following the same segments over time in four U.S. systems. Three systems showed greater sensitivity at low starting frequencies. Minneapolis–St. Paul showed the reverse. Even the within-segment estimates could reflect agencies responding to changing demand.
- [TCRP Report 95, Chapter 9](https://www.trb.org/publications/tcrp/tcrp_rpt_95c9.pdf#page=16) puts the average bus service response around 0.5 and documents variation and diversion from other lines. [TCRP Report 165, Chapter 4](https://onlinepubs.trb.org/onlinepubs/tcrp/tcrp_rpt_165ch-04.pdf#page=39) summarizes average frequency responses around 0.3–0.5 and reports stronger responses where buses initially run infrequently.
- The [previous V3 Portland check](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/docs/methods/ridership-validation.md#portland) estimated 0.44 for 25 changes. That study used revenue hours as a proxy for trips. It is useful context with a different service measure.

## What happened when agencies changed service

I matched weekday boardings with scheduled departures in Boston and revisited Pittsburgh’s historical service changes. The main comparisons limit the change in service span to one hour. Each route’s observed growth is divided by the median growth on relatively unchanged routes in its system and period. This accounts for broad changes such as recovery in transit demand. Local economic shifts, reliability, transfers and simultaneous network changes can still affect the result.

| Measure | Boston, MBTA | Pittsburgh, PRT |
|---|---:|---:|
| Changes / distinct routes | 45 / 36 | 40 / 34 |
| Increases / cuts | 13 / 32 | 9 / 31 |
| Fitted elasticity, all qualifying changes | 0.63 | 0.52 |
| Fitted elasticity, increases only | 0.65 | 0.61 |
| Approximate 95% resampling interval, all qualifying changes | 0.49–0.78 | 0.36–0.71 |
| Increases where boardings per scheduled trip fell | 11 of 13 | 9 of 9 |

**In 20 of 22 increases, boardings per scheduled trip fell** after accounting for the system trend. This measures use per scheduled departure. Revenue hours can change differently if running times change. A route can carry substantially more people even as average productivity falls.

Only two cases increased trips by 80% or more. MBTA Route 76 went from 20 to 44 weekday trips in fall 2024–25. Reported daily boardings rose from about 275 to 445. After adjustment for the system trend, that was about 58% growth, versus 67% from the 0.65 rule. Pittsburgh P17 doubled from 14 to 28 trips, but only 54% of the larger stop set shared IDs. Neither observation establishes a universal doubling effect.

### Choice of elasticity

The following figures are median absolute percentage errors in the resulting trend-adjusted weekday boarding level, starting with **known** ridership. They measure performance on changes to existing service. A completely new route has additional uncertainty.

| Response assumption | Boston | Pittsburgh |
|---|---:|---:|
| No response | 14.32% | 15.53% |
| 0.50 | 9.15% | 9.09% |
| 0.60, the V2 default tested as a single power | 8.31% | 8.51% |
| **0.65, V3 default** | **7.48%** | **7.10%** |
| 0.75 | 7.39% | 6.81% |
| 1.00, proportional | 11.45% | 10.55% |
| Variable with starting headway | 7.49% | 7.89% |

**Choose 0.65.** The 0.75 rule won on median percentage error by 0.09 and 0.29 percentage points. It also tended to exaggerate the magnitude of the change more. Across Boston and Pittsburgh respectively, the median overstatement in the direction of the service change was 2.73 and 3.97 percentage points of baseline ridership at 0.75, versus 1.32 and 1.68 at 0.65. The 0.60 rule had even less directional bias and slightly lower error weighted by boarding volumes, but larger typical route errors. The evidence supports a band of reasonable choices. The gains-only estimates, consistency with V3 and the risk of overstating returns favor 0.65 for planning.

I also tested the proposed elasticities of 0.75, 0.65, 0.55 and 0.40 across the 60-, 30- and 15-minute boundaries. The calculation applied each rate only to the part of the change inside its band, so passing a boundary did not cause a jump. It used average spacing estimated from span and trips, with two directions assumed for Pittsburgh. This is a rough test for peaked or one-way services. There is no clear advantage to the extra rules.

## What happens with no observed count

### Test 1. Estimate one proposed service plan

I held out each route in turn, then separately withheld all designated launches at the same agency together. These are tests of the starting estimate. They do not measure the effects of adding trips.

| Method | Median error, 419 routes | Median error, 16 launches | Launches within half to double | Median multiple when service doubles |
|---|---:|---:|---:|---:|
| Current V3 | 18.75% | 36.29% | 12 | 2.345 |
| Reselect peers and adjust their productivity | 18.71% | 39.55% | 11 | 2.16 |
| Match on density alone, normalize service | 36.95% | 61.27% | 9 | 1.57 |
| Same reference service everywhere | 45.12% | 54.81% | 9 | 1.57 |
| Infer reference service from similar corridors | 34.30% | 58.37% | 10 | 1.57 |
| Match on four corridor measures, normalize productivity | 30.82% | 59.52% | 10 | 1.57 |
| Same four measures, normalize boardings directly | 33.31% | 59.39% | 9 | 1.57 |

The common reference is 60 daily trips, 30 for loops, approximating half-hourly service over 15 hours. It tests the principle behind V2 normalization without reproducing V2’s full scoring model. The four measures are demand per acre, total nearby weighted demand, minutes per mile and revenue hours per trip. Each gets equal weight after taking logs and standardizing within the eligible agency pool. The inferred reference is the median trip count of up to eight such peers, followed by V3’s usual matching at that service level. Normalized productivity adjusts peer boardings per hour by the trip ratio raised to −0.35. Direct normalization scales the peer’s boardings by the ratio raised to 0.65.

The best of the frequency-independent alternatives still had a median **74% overestimate** on the 107 routes with fewer than 40 weekday trips. That matters for smaller systems. I would reject all of these as a general replacement. The 419 cases cover five agencies. The launch sample overlaps them, 12 of 16 launches are in Utah and several took over existing service. A new agency or greenfield corridor can differ considerably.

### Test 2. Compare two timetables without a route count

In each of 40 Pittsburgh changes I removed the subject route from its starting year’s comparison pool. I rebuilt the starting forecast from that year’s schedules, the V3 worker and other routes’ observed counts. Both approaches began with the same estimate. I then changed the number of trips while holding the corridor and revenue hours per trip fixed. The separate approach ran V3’s peer search again. The linked approach retained the starting estimate and applied 0.65.

| Measure | Separate forecasts | Linked schedules |
|---|---:|---:|
| Median error in the after/before ridership ratio | 15.75% | **7.10%** |
| Median error in added or lost boardings, as a share of observed starting boardings | 14.33% | **9.07%** |
| Correct direction of productivity change | 11 of 40, plus 6 ties | **34 of 40** |
| Median error in final ridership level | **20.21%** | 23.97% |
| Median error in final ridership level, nine increases only | 39.51% | 38.95% |

The linked approach was closer in 30 of 40 ridership ratios and 27 of 40 absolute boarding changes. Restricting the sample to 30 changes with at least 85% shared stop IDs yielded ratio errors of 15.58% and 7.10%. The productivity test compares boardings per departure under constant run time. The linked method predicts lower productivity for every increase and higher for every cut. Its success here reflects that common pattern. It cannot identify the exceptions.

**The tradeoff is real.** A flawed starting estimate carries through to every linked result. The ratio cancels the starting estimate, so the 7.10% result does not validate a new route’s total. The more relevant test for a consultant estimating extra riders from extra spending is the second row, where both starting and response errors count.

For example, Pittsburgh P7 increased from 18 to 23 weekday trips. Adjusted boardings grew by about 51. The two forecasts implied gains of 115 and 52. On P68, 29 to 41 trips, the observed gain was about 340 and the forecasts implied 333 and 190. Both comparisons use estimates with the target route’s count hidden. A strong response can occur. The app lacks evidence to assign one by default.

## Recommended V3 behavior

1. **Use actual counts first.** Where a proposal changes a counted route, keep the existing change calculation with the agency’s own count. Preserve V3’s route pairing and replacement rules. A brand-new route with no count gets the existing peer estimate for its specified base plan.
2. **Add “Compare frequency” to a new bus route’s result.** Use the displayed timetable as the named reference when the planner starts a comparison. Show its weekday trips, peer estimate and reference label in the result and export. Offer alternatives in the same view, such as the 30-, 20- and 15-minute schedules. Keep alternatives mutually exclusive so they cannot be summed into the network total. No new elasticity control is needed. V3 already has **Settings → Ridership elasticity → Trips**. Reuse and disclose the effective project value. If an override reaches or exceeds 1, make its productivity implication clear.
3. **Specify the reference before comparing.** For a new line, prefer the agency’s funded or otherwise defensible base proposal. Choose one ordinary service plan and document the reason if there is no adopted plan. Review the selected peers and existing warnings. Do not automatically pick the most frequent or least frequent option, an assumed 30-minute service, the last edit or the first project opened.
4. **Keep one common baseline throughout.** Use the unrounded typical forecast multiplied by (alternative weekday trips ÷ reference weekday trips) raised to 0.65. Count scheduled weekday departures over both directions. Inverting headways works only for equal spans with uniform service. Use actual trip counts for peak-only improvements and disclose that V3 has no peak-specific response. Keep the same baseline when adding an alternative or changing the display order. Calculate each row from the reference, never from the previously viewed row.
5. **Give the agency a useful decision table.** Show typical boardings, change in boardings, boardings per revenue hour, cost per boarding and, when meaningful, incremental cost per additional boarding. Use the actual costing calculation for each schedule. Align the time periods of boardings and dollars. Suppress the incremental ratio for a zero or negative gain. Label the result as route boardings. Riders can divert from other lines, so these are not net new system trips.
6. **Keep uncertainty legible.** Carry the existing baseline low, typical and high estimates through the same typical change factor for comparable levels. Give the incremental response its own compact sensitivity using the current Trips settings on the same typical base. For 500 boardings and double service, the default weak, typical and strong responses add about 116, 285 and 500. Reverse the endpoints on cuts. Do not subtract opposing extremes of unrelated forecasts. These are scenarios, not a probability interval. Keep sensitivity in expanded detail. This presentation recommendation has not been tested for statistical coverage.
7. **Set limits.** Restrict the comparison to unchanged stops, direction pattern, alignment, service span, travel time assumptions and common data vintage. A pure retiming with the same number of trips gets no modeled frequency gain. A materially different design needs its own forecast. Flag peak crowding, missed transfers, major span changes, limited-stop overlays or a change in reliability for separate planning review where known. Warn beyond double or below half service. An alternative with no trips has no route boardings and no per-boarding cost. Do not calculate a ratio from zero or a missing reference. Retain V3’s minimum of three usable comparisons.

### Why the reference must be visible

In the 419-route experiment, starting with the doubled schedule as an independent peer estimate and working back to the original timetable produced a median estimate **49% higher** than using the original timetable as the reference. The elasticity formula itself reverses exactly. The difference comes from using two different peer estimates. Applying a hidden reference based on edit history would allow two planners to save the same plan with different forecasts.

The proposed feature should preserve the reference service plan and its relationship to the alternatives. Recompute the reference and descendants together if counts, exclusions or market data change. Preserve the reference when comparing, saving, reopening or reordering options. A deliberate rebase should be visible. Without a shared reference, keep the warning against inferring frequency effects by comparing stand-alone estimates. **The risk of an optimistic first estimate for an unusually frequent new route remains.** Check whether the corridor really resembles the selected routes before relying on it.

### App handoff

The study used [V3 at eba440d](https://github.com/caseywalrath/transit-analysis-tool/tree/eba440defa55b119dace56d984bd657097c6088a/v3). The references below identify integration points for a later approved implementation.

- [Ridership calculations](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/engines/ridership.ts#L16) contain the trip defaults and the change formula. Keep [peer selection and baseline ranges](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/engines/ridership.ts#L73) for the reference. A simple helper should apply only the trip factor for qualifying alternatives.
- [Result assembly](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/ridership.ts#L96) chooses between observed counts and peers. Create the reference once here or from its output. Do not call the peer search for each alternative. [Project assumptions](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/project/assumptions.ts#L152) already supply the trip response.
- Verify identical, reversed and chained comparisons, zero service, missing counts, large changes, sparse peers, project overrides, exclusion changes, saved references and exports. Verify no change to stand-alone estimates or network totals. Follow V3’s saved-project and calculation version rules for any changes that persist.

## Evidence and repeatability

**Boston.** [MBTA trip and stop counts](https://www.arcgis.com/home/item.html?id=8daf4a33925a4df59183f860826d29ee) and the [agency’s timetable archive](https://github.com/mbta/gtfs-documentation/blob/master/reference/gtfs-archive.md). I compared adjacent fall seasons in 2016–19 and 2022–25. Each timetable uses the third Wednesday of October, including calendar exceptions. I summed weekday average stop boardings and checked represented departures by route, direction, variant and start time against independently scheduled bus trips. Required agreement within 5% in both years, at least 85% shared stop IDs relative to the larger stop set, the same route ID, a change of at most one hour in first-to-last departure span, at least 100 starting boardings and positive ending boardings. One day approximates a season. Repeated sequence rows and changes in sampling can affect results. A stricter check with 90% stop overlap, 30 minutes of span, 2% schedule agreement, no repeated sequence rows and at most 10% change in mean stop count per trip left 33 cases and an elasticity of 0.64. Without the system trend adjustment the main estimate was 0.54.

**Pittsburgh.** [PRT weekday counts](https://data.wprdc.org/dataset/prt-monthly-average-ridership-by-route), [GTFS archive](https://data.wprdc.org/en/dataset/gtfs-archive) and [the earlier V3 span study](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/docs/research/service-span.md). Consecutive spring pairs in 2017–19 and 2022–26. The 40-case subset uses first departure to last arrival. The 50-case original including larger changes fits 0.65. For the paired test I rebuilt the six starting years from archived GTFS with 93–96 other counted routes each. The V3 worker uses historical route geometry and default costing, a quarter-mile catchment, 2024 population and job inputs and 2020 blocks. These later demographic inputs are held fixed across each comparison. April and May counts are averaged where available. The exercise isolates the change in departures. It is a retrospective simulation, not a strictly prospective validation.

**Common checks.** Both samples use a trip ratio of at least 1.15 in either direction. This includes cuts of about 13% or more. Requiring a literal 15% change from the original service left 37 cases in each city and estimates of 0.63 and 0.52. Control routes had less than 5% change in trips and at least 100 boardings each year. The fitted slope regresses log adjusted boarding ratios on log trip ratios through zero, with one observation per route-period change. Large proportional changes carry more leverage. The resampling intervals use 5,000 draws of whole route IDs within each city, retaining repeated years together and holding trend factors fixed. They omit common year shocks and model uncertainty. This is observational evidence. It cannot separate every concurrent market change or prove causation.

**Starting estimates.** The [five-agency study](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/docs/research/fixed-route-frequency.md) documents dates, exclusions and why the reconstruction contains 419 of the originally reported 420 bus routes. The new tests add two fields, total weighted demand and minutes per mile, from the same V3 worker snapshots. Fractional changes in the stress tests are analytical multipliers.

The accompanying reproduction bundle contains the analysis scripts, reduced public-data inputs and reproduction instructions. It excludes raw GTFS and passenger archives. The study does not estimate rail response, peak crowding relief, linked passenger journeys or network-wide gains.
