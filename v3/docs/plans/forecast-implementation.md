# V3 forecasting follow-up

**Status — awaiting lead approval.** Two implementation PRs follow [#98](https://github.com/caseywalrath/transit-analysis-tool/pull/98). Start from merged Part A and Part B. The [microtransit study](../research/microtransit-operations/V3-microtransit-study.md) and [bus study](../research/bus-frequency-comparison/V3-frequency-study.md) record the experiments. This plan defines the scope.

## A · Microtransit

Use four commits. The integrator owns calculation decisions, migration and visual review. Reuse existing controls and tooltips. Put explanations in the guide.

1. **Same-day results and speed label** (implementer). In MicrotransitAnswer and its table, print and export helpers, give Low, Typical and High equal space side by side. Use weekday or the first operating day available across the zones. Include only zones running that day. Show requests, vehicles in service, average wait, served and unserved together. The fixed-fleet view currently pairs annual wait with daily vehicles. Use ZoneDay for both fleet modes, multiplying unrounded requests by served for a fixed fleet or completion for a wait target. Weight waits by completed rides. Show a blank wait for zero served and unknown outcomes for missing dispatch or a fleet beyond the search limit. Keep annual costs inclusive of time after closing and use completed rides for cost per ride and productivity. Rename the project’s Average speed to **Driving speed**. Tooltip “Travel speed between stops.” Keep 22 mph.
2. **Weekend demand** (integrator, dedicated commit). For new projects change Saturday and Sunday from 35% and 25% to 60% and 50% of weekday requests at equal hours. Evidence leans toward large seven-day systems. This can raise fleet needs and costs in Microtransit and for public trips in Commingling. Preserve explicit settings and materialize prior defaults for old files with omitted values, including on resave. Preserve ADA demand.
3. **Local demand** (implementer). Enable the existing **Trips per 1,000 people** field for Anywhere. Pass its rate through the same demand calculation as other zones, including public trips in Commingling. Preserve the project rates when unset. Store only the existing rate override. In the guide use weekday passenger requests, including refusals when known. Completed rides give a lower bound when service is constrained. Divide requests by residents plus jobs in thousands and by the share of weekday demand within service hours. Use the hourly weights in tripsOn relative to 6 am–8 pm, capped at 100%. Include a worked hours example and lookup weights in the guide.
4. **Shared rides** (integrator, dedicated commit). Replace the switch with Off, Short detours and Long detours throughout inputs, results, exports, print and guide. Off uses today's solo behavior. Long detours uses today's enabled rule. For direct minutes d, Settings allows (rideShare − 1) × d + rideExtra extra minutes. Short detours allows the least of that amount, half of d and five minutes. Apply the zone choice to public requests in both standalone and mixed dispatch. Preserve ADA ride rules. New zones start at Short detours. Migrate old false to Off and true or omitted enabled defaults to Long detours. Calculate the Shared rides tooltip from current Settings for a ten-minute trip. Default extra minutes are 0, 5 and 10 respectively.

**Example.** With 50,000 residents plus jobs and a window covering half of weighted weekday demand, 50 requests imply 50 ÷ 50 ÷ 0.5 = 2 per 1,000. At full hours this gives 100 weekday, 60 Saturday and 50 Sunday requests. If three vehicles serve 54 on Saturday with a 12-minute wait, show 60 requests, 3 vehicles, 12 minutes, 54 served and 6 unserved.

**Evidence and checks.** Explain Short detours as a planning judgment about inconvenience. In the experimental comparison with pickup protection the median absolute gap to seven observed fleets widened from 22% to 28% while waits came slightly closer. Recommend checking Off before relying on sharing savings. Rerun the 14-zone check with the exact Short detours rule alongside the current rule using identical inputs and seeds. Publish both in methods/demand-response-vehicles.md with signed differences, counts above and below observed fleets, ties and the direction of bias.

Test both fleet modes, weekend-only and mixed days, weighting, rounding, missing results, after-hours cost, Anywhere rate reset and partial spans. Check old files, locked results and new defaults, both dispatch paths and ADA parity. Test 4/10/20 direct minutes (Short maxima 6/15/25, Long 11/20/35), tighter Settings and live tooltip updates. Update guide.md, settings.html, adjusting.md, analysis-guide.html, analyses.md, architecture.md, method versions and CHANGELOG.md.

## B · New bus frequency table

**One commit** (integrator with implementer). In RidershipAnswer reuse the Microtransit wait table style. Show a read-only table only for one new bus route with no count and a valid similar-route estimate. Start each time from its current weekday timetable. Hold path, span and run time fixed. Use half, current, 1.5 times and double trips. Multiply unrounded Typical boardings by the trip ratio raised to the project Trips elasticity (default 0.65). Scale revenue hours and service cost with trips using existing costing rules. Divide cost by unrounded boardings. Save nothing. Existing projects gain this view when eligible.

Example at $100 per revenue hour and 30 minutes per trip, rounded for display.

| Weekday trips | Typical boardings | Revenue hours | Cost per rider |
|---:|---:|---:|---:|
| 20 | 319 | 10 | $3.14 |
| 40 | 500 | 20 | $4.00 |
| 60 | 651 | 30 | $4.61 |
| 80 | 785 | 40 | $5.10 |

**Guide and methods.** “How many riders would this route carry?” Use the forecast with the timetable you expect to run. “What would more or less frequency gain or lose?” Use the table. Doubling trips adds about 57% with the same market. Forecasting again with double the trips typically added 134% in the study because more frequent peers usually serve stronger corridors. The table inherits the starting forecast’s error. Update guide.md, analysis-guide.html, methods/ridership.md, analyses.md and CHANGELOG.md.

**Checks.** Verify eligibility, the example, custom elasticity, current-row agreement, odd trip counts (show fractional equivalents), zero denominators and identical results after editing back or reopening. For both PRs run typecheck, unit tests, build and browser checks in light and dark. Inspect narrow panels and print.

## Considered and declined pending new evidence

- Per-zone driving speed adds setup work. One project speed suffices for high-level planning.
- A Compare operations panel duplicates changes available through Driving speed and Shared rides.
- Two-minute pickup protection adds a dispatch rule for a small fleet difference, 116 vehicles versus 114 with the detour limit alone.
- Saved frequency references, named options and option schedules add state and can give identical designs different results. The current timetable answers the comparison directly.

## Progress log

Research and scope revision prepared by Codex. Both implementation PRs await approval.
