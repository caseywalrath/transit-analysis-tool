# V3 implementation plan for bus frequency and microtransit

**Status · Proposed for review, December 30, 2026.** The studies and plan form the first pull request. No app change has been approved, built or published under this plan. Resume at the [progress log](#progress-log).

## What a planner should be able to answer

| Planning question | Recommendation | What stays the same |
|---|---|---|
| What would another bus every hour buy us on this proposed route? | Compare weekday schedules against one named reference. Show the change in boardings, productivity and cost. | A single new-route forecast still uses its peers. A counted route still starts with its count. |
| How many people would request a ride? | Lead with demand before fleet limits. Accept a local weekday passenger total when available. Use 60% and 50% for full-day Saturday and Sunday in new projects. | Start at 2 requests per 1,000 residents plus jobs. Keep 1 and 3 as lower and higher workloads. Keep the adjustment for hours. |
| What can we operate? | Show vehicles in service, average wait, served and unserved requests on the same day. Test slower traffic and solo service separately. | Set vehicles or a wait target. Keep 22 mph when local speed is unknown. Keep the existing fleet allowance separate. |
| How much does sharing buy us? | Let feasible matches determine sharing. Offer Off, Limited and Flexible. Start new general-public zones at Limited. | No target percentage, advance reservations, forced matching, presumed cancellations or change in underlying demand. |

The app should work without new required inputs. Avoid automatic service replacement, destination modeling, new demographic multipliers, live routing, rider willingness scores and network-wide claims about diverted riders. Keep V2 outside this work.

**Decisions for the lead before production work.** Approve the opt-in comparison and its scope, the same-day presentation, the new weekend defaults, the local entry and speed override, and the proposed protection for shared rides. The recommendations below are specific so each can be accepted or deferred independently. The weekend and sharing changes deserve separate sign-off because they can change staffing or cost. Defer any rule without approval. Preserve previous studies.

## Evidence behind the choices

Read the [bus study](../research/bus-frequency-comparison/V3-frequency-study.md) and [microtransit study](../research/microtransit-operations/V3-microtransit-study.md). Each includes primary sources, study limits, examples and model references. The four offline demonstrations explore results. Their layouts are research aids only.

| Evidence | Decision and limitation |
|---|---|
| [Bus comparison](../research/bus-frequency-comparison/paired-out.json) · The ordinary forecast gave 2.345 times the boardings at twice the service in the median of 419 trials. In 40 Pittsburgh schedule changes, holding the reference fixed reduced median error in the change ratio from 15.75% to 7.10%. Error in the final level rose from 20.21% to 23.97%. | Keep the current starting estimate. Use the project's Trips response only when comparing. A biased reference affects every option. The 7.10% figure cannot be used as a forecast accuracy claim. |
| [Boston and Pittsburgh](../research/bus-frequency-comparison/sensitivity-out.json) · In 20 of 22 service increases, adjusted boardings per departure fell. Estimated responses for increases were about 0.65 and 0.61. | Keep 0.65. Doubling trips implies about 57% more boardings and 22% fewer boardings per hour if hours double. Evidence for very large changes is sparse. |
| [Weekday observations](../research/microtransit-operations/zones.csv) · 19 zones, eight operators. Completed passenger rates at the lower quartile, median and upper quartile were 0.97, 1.59 and 2.76. | Served passengers omit unmet demand. Retain 1, 2 and 3 as workload cases. Use the corrected Montgomery County passenger counts in the follow-up and preserve the earlier booking figures as study history. |
| [Weekend comparison](../research/microtransit-operations/weekend.py) · Four operator comparisons had median Saturday and Sunday shares of 75% and 58%. | Propose 60% and 50%, replacing 35% and 25% for new projects. The sample favors established seven-day operations. These are conservative judgments. |
| [Travel and fleet study](../research/microtransit-operations/fleet-by-zone.csv) · The 12 mapped simulations with the original sharing rules required 102 vehicles at 22 mph and 121 at 18 mph. | Retain a fallback and test sensitivity. Paid hours include time spent waiting and boarding. Dividing revenue miles by revenue hours understates driving speed. |
| [Sharing study](../research/microtransit-operations/sharing-summary.csv) · With identical pickup protection, Off, Limited and Flexible required 136, 116 and 103 vehicles across the 12 cases. At the same 102 vehicles they served 84.4%, 92.4% and 96.4%. At 20 requests in each of four zones, Limited saved no vehicles. | Limited is a proposed rider protection. Among seven historical fleet comparisons the median absolute fleet gap worsened from 21.6% to 28%. Wait error improved in the nine available comparisons. No universal saving is established. The original 102-vehicle case lacked pickup protection. Keep it separate from Flexible. |

## Branches, evidence and pull requests

The documentation worktree starts at `88095a8` on `codex/v3-forecast-plan`. [Part A, PR 96](https://github.com/caseywalrath/transit-analysis-tool/pull/96) at `b539f16` and [Part B, PR 97](https://github.com/caseywalrath/transit-analysis-tool/pull/97) at `eba440d` were open against that same main revision at review. Neither contains this plan. The follow-up scripts use the pinned Part B engine. Some experiments reproduce Part A's adaptive sampling in memory. They are separate from tests of the eventual integrated build.

1. **PR 1 · Research and plan only.** Review the three commits below. Link both prior PRs. Keep the historical reports intact. Present the new comparison as answering a different question from the earlier attempt to replace the new-route model. Keep live guidance unchanged until each feature works.
2. **PR 2 · Microtransit results and demand.** Phases 1–3. Start from updated main with Part A's forecast fixes, adaptive sampling and completion accounting present. Reconcile Part B's research and method notes before editing the same files. If either PR is still open, verify the integrated base on a disposable branch or wait for the dependency. Never silently use the Part B app as the Part A baseline.
3. **PR 3 · Bus schedule comparison.** Phases 4–5. Independent of the new microtransit math. Start from current main after the prior saved-file changes are integrated. Keep the baseline, comparison and export together in this PR.
4. **PR 4 · Microtransit operations.** Phases 6–8. Base on the same-day results and local calibration work. Include both the gains and the adverse historical fleet check. Make the sharing policy easy to review separately from the speed change.

Before each branch, check actual merge state, newest main, clean tree, file version and `METHOD`. Confirm the expected changes by behavior if PRs were squashed. Avoid committing another PR's changes. Open, push or merge only when directed. A merge to main publishes the site.

### Research commits

| Commit | Contents under `v3/docs/` | Review |
|---|---|---|
| R1 · Document the weekday bus frequency comparison | `research/bus-frequency-comparison/` with [reproduction instructions](../research/bus-frequency-comparison/README.md), public inputs, scripts, outputs and [16-route demonstration](../research/bus-frequency-comparison/Frequency-comparison.html). | Confirm 419 cases, 16 launches, 45 Boston and 40 Pittsburgh changes. Report both change and level error. |
| R2 · Document microtransit demand, speeds and shared rides | `research/microtransit-operations/` with [reproduction instructions](../research/microtransit-operations/README.md), grouped public inputs, code, outputs and explorations of [demand](../research/microtransit-operations/Demand-and-fleet.html), [speed](../research/microtransit-operations/Speed-and-productivity.html) and [sharing](../research/microtransit-operations/Shared-rides.html). | Verify 19 observations, units, 12 mapped cases, 264 fleet rows and 568 sharing comparisons including repeat controls. Keep simulations separate from actual operations. |
| R3 · Record the V3 implementation and review plan | This file, `plans/README.md`, `docs/README.md` and the V3 orientation pointer. | Check relative links and provenance. Confirm zero app, project-format, test or published-method changes. |

Run studies from copies using the pinned checkout in each README. Exclude raw downloads, client files, access keys, local paths, caches, generated ZIPs and temporary browser files. The repository copies contain the offline snapshots. A full rerun can use the public-data extraction steps separately. No simulation runner or study HTML belongs in the app bundle.

## Interface contract checked against V3

I inspected Part A's single-route forecast, schedule editor and **Method and sources** in local Chromium with the Denver fixture and synthetic counts in both themes. I checked the rendered zone editor and Microtransit results in the existing browser-test captures and read the corresponding components. The observed right panel was 340 pixels wide. These are existing screens. Proposed controls still require a rendered review.

| Existing location | Proposed change | Existing components to reuse |
|---|---|---|
| **Ridership Forecast** for one new bus route. The scenario table ends with Trips, Revenue hours and Already near transit. Similar transit routes follows. | Put a collapsed **Compare frequency** section between these two blocks. Keep the existing peer list, exclusions and warnings. | `ui/results/RidershipAnswer.tsx`, `Section`, `Value`, `figures scenarios`, `ui/schedule/ScheduleField.tsx` and `ui/results/resultTable.ts`. |
| **Zone settings** has day switches, hours, paired vehicles and wait fields, a three-way Trips choice, places, Shared rides and cost fields. For ordinary polygons the service fields appear in the result. | Replace the Shared rides switch in place with the same joined choices as Trips. Place optional calibration fields in the existing settings flow. Do not add a setup wizard. | `ui/results/MicrotransitInputs.tsx`, `ZoneSection`, `ResultService`, `ServiceFields`, `PatternFields`, `SizeFields`, `ChoiceField`, `NumberField`, `zoneWords.ts`. |
| **Microtransit** shows Low, Typical and High, then a wait table with the selected fleet emphasized, or a zone table. | Lead with the typical day. Keep workload and annual details accessible. Extend the current wait comparison with an optional operating comparison. | `MicrotransitAnswer.tsx`, `microtransitRows.ts`, `figures.ts`, `Section`, `Value`, existing numeric cells and current-row emphasis. |
| **Method and sources**, guide link, table below the map, print | Keep effective assumptions and units in these existing destinations. | `ui/results/ResultDetails.tsx`, `ui/SourcesDialog.tsx`, `ui/results/resultTable.ts`, `ui/TableArea.tsx`, `ui/print/said.ts`, `ui/print/sheets.ts`. |

All source paths start at `v3/src/`. Follow [the design rules](../design.md). Use existing spacing, fonts, table rules and tokens. The panel contains names, values, short labels and actionable warnings only. No visible explanations, subtitles, tips, info buttons, banners, extra dashboard, chart or settings page. Put a short definition on a label only when needed through `ui/tips.ts` and the existing tooltip context, including `ZONE_TIPS`. Keep the dotted underline, keyboard access and accessible description. Use `ui/warnings.ts` for a real limitation. Reuse the existing Method rows and links to editable settings. Put the reasoning in the guides.

The following definitions belong in tooltips only.

- **Requests** — “Passenger trips requested before the fleet limit.”
- **Average wait** — “Time from request to pickup for passengers served.”
- **Reference** — “All options use this timetable and its estimated boardings.”
- **Driving speed** — “Include traffic and signals between stops. Exclude time at stops and time waiting for requests.”
- **Shared rides** — “Limited caps extra riding time at half the direct ride or five minutes, whichever is less. Flexible uses the project limits.”

## Delivery rules for every phase

Use one reviewable commit per phase. Record the commit subject, changed numbers, checks, exceptions and next handoff in the progress log. Use `Verified:` lines in the commit message. The class labels describe responsibility for future work. No delegation is required. The integrator owns numerical choices, migration, integration and visual review.

- **Before coding**, confirm approval for the affected screens, defaults and published numbers. Read [analysis rules](../analyses.md), [adjusting the analyses](../adjusting.md), [the saved shape](../architecture.md#changing-the-saved-shape) and the relevant method. Use the actual version on the integrated branch.
- **Calculation changes** get a `METHOD` increase in `results.ts`. Include every calculation input in the worker question or in the correct derived-result dependencies. Keep pure calculations in `engines/`, worker work in `data/` and saved edits in `project/`. Keep UI expansion state transient. Test undo, redo, locking, save, reopen, cancellation and stale replies.
- **Saved changes** follow `project/types.ts`, `project/open.ts`, `brokenLinks`, `test/fixtures/projects/`, `test/openFile.test.ts`, `docs/architecture.md` and `CHANGELOG.md`. Migrate when an omitted field would change meaning. Only use the documented optional-field exception when omission is safe. Never assign a speculative version now.
- **Checks** start with the focused files named below. Before each implementation commit run `pnpm typecheck`, `pnpm test` and `pnpm build` from `v3/`. Run `pnpm test:e2e` for screen changes. Preserve existing expectations and root golden files. Investigate any difference, report old and new values and obtain approval before changing protected expectations. Use `test/copy.test.ts` and the existing accessibility checks.
- **Visual review** compares before and after at the actual narrow, default and wide panel sizes, both themes, keyboard navigation, zoom, long names and large values. Inspect screenshots, the bottom table, print and exported figures. Check collapsed, expanded, empty, warning, stale and locked states. Wide tables stay below the map.
- **Documentation ships with behavior.** Update the relevant entries in [the guide to analyses](../analysis-guide.html), [user guide](../guide.md), [settings guide](../settings.html), [adjusting](../adjusting.md), [analyses](../analyses.md) and [changelog](../../CHANGELOG.md) whenever their claims change. The phase lists below specify additional method work. Do not defer corrections to a final documentation sweep.

## PR 2 · Microtransit results and demand

### Phase 1 · Align daily demand, fleet and wait

**Integrator.** Commit “Show requests and service on one operating day in V3.” This works with today's assumptions. It removes a misleading comparison between an annual average and a single day's fleet.

1. Start with `project/microtransit.ts` (`dayShown`), `data/microtransit.ts` (`servedIn`), `microtransit.ts` (`zonesEstimated`) and `engines/microtransit.ts` (`zoneFigures`, `zonesTogether`). Build a shared daily summary from the typical case. Use weekday when any selected zone operates then, otherwise Saturday, then Sunday. Show the actual day. Include only zones operating on that day. Keep every operating day in the Days table.
2. Use unrounded requests multiplied by the appropriate completion share, `served` for a fixed fleet and `completion` for a target. Subtract from requests to get unserved. Sum completions before weighting pickup waits and overlap. Sum simultaneous in-service vehicles across active independent zones. Preserve the existing overlap warning. Do not combine maximum fleets on different days into a daily figure.
3. In the existing result panel, show **Weekday requests**, **Vehicles in service** and **Average wait**, then **Served** and **Unserved** together. Keep the existing wait table and fleet highlight. Use the existing Low, Typical and High table for expanded workload and annual figures. Keep `SizeFields` placeholders, zone summary, table, map day, print and export consistent. Preserve exact values internally. Round displayed passenger counts coherently.
4. Keep annual cost and productivity on completed rides across all operating days. Include time finishing trips after closing. Separate **Vehicles needed** including the allowance from daily vehicles in service. Preserve scheduled fleet cost even on an idle day. A known zero demand gives zero served and unserved. Suppress waits, sharing and per-trip costs with no pickups. Missing dispatch or a failed fleet search is unknown. Never convert it to zero wait or full service. Recalculate outdated results before using missing completion data.
5. Correct `ui/SourcesDialog.tsx` now. Part A uses `seedsFor`, yet Microtransit and Commingling still say “Three simulated days”. Derive the effective count or range from the actual run, including combined workloads for Commingling. Replace the incomplete revenue-hours description with scheduled hours plus time after closing. Tie the historical wait difference to its validation sample in the guide. Do not add four minutes to simulated waits.

**Done when** two zones with 100 requests each, serving 90 at 10 minutes and 50 at 20 minutes, show 200 requested, 140 served, 60 unserved and about 13.6 minutes before panel rounding. Check target, fixed, mixed, weekend-only, disjoint days, overlap, fractional demand, true zero, missing results and the 60-vehicle ceiling. Match the selected wait row, Days export and print. Use `test/microtransit.test.ts`, `test/shownResults.test.ts` and the `microtransit`, `zones` and `forecastIntegrity` browser specs. Update [Microtransit](../methods/microtransit.md), [vehicle calculations](../methods/demand-response-vehicles.md) and [Commingling](../methods/commingling.md).

### Phase 2 · Protect older projects and change weekend defaults

**Integrator with structural migration fixtures.** Commit “Use new weekend assumptions for new V3 microtransit projects.” This is the first change to demand.

- Set the Saturday and Sunday starting shares in `engines/microtransit.ts` and follow their existing path through `project/assumptions.ts`, `project/settings.ts` and `tripsOn`. Keep one source for each value. The project fields use percentages and the engine uses fractions. Apply the weighted hour share once, capped at one. Do not alter weekday rates, day counts, operating hours or ADA demand.
- `assume` normally omits defaults. Before adopting the new defaults, migrate missing weekend shares in old projects to explicit 35 and 25. Preserve explicit values independently, including zero. A deliberate reset adopts the new defaults. Test settings, locked studies, old samples and reopening after save. Document why old projects can show an override.
- The same project assumptions feed the public trips in Commingling through `zonesAsked`. Apply the effective public weekend split consistently to those trips and explicitly disclose this in the PR. Keep booked ADA demand, booking windows, costs per hour and the mixed dispatch policy unchanged. Verify both analyses. If preserving the entire mixed forecast is required, settle a separate public-demand rule before enabling this change.

**Done when** 100 full-day weekday requests imply 60 and 50 on a new project's full weekend days and 35 and 25 on an inherited older study. Half the weighted Saturday demand gives 30 in a new project. A closed day stays closed. Check fixed and target fleets, annual costs, settings reset and one-sided overrides. Focus on `microtransit`, `openFile`, `commingling` and `comminglingResult` tests. Update the settings pages, Microtransit assumptions and Commingling methods. Link the four comparisons and explain the potential double discount for short days.

### Phase 3 · Use one optional local weekday observation

**Integrator and implementer.** Commit “Calibrate a microtransit zone from local weekday requests.” A planner with no local evidence can skip this entire step.

1. Add **Local weekday requests** as an optional `NumberField` in the existing service fields for Anywhere, Hubs and Set points. Allow it for a named zone or one ordinary polygon. Never copy one count to several polygons. Store it against the polygon identity. Keep the existing manual rate for constrained patterns. A local observation takes precedence while active. Present one active source at a time and reveal the previous rate on clear. Never silently discard a typed value on a pattern change.
2. Use one representative weekday's passenger requests. Explain in the guide how to reconcile completed passengers with distinct eligible capacity denials, eliminating repeat attempts and eventual pickups. Exclude cancellations, no-shows and ineligible trips. Completed passengers alone may be tested as a lower bound through an explicitly identified sensitivity. Do not silently promote them to observed demand. Allow an optional source period alongside an entered observation. Leave an unknown period unspecified.
3. Capture contemporaneous eligible residents plus jobs, data vintage, boundary, trip pattern, relevant places and weekday hour share when entered. Use `ridersIn` and `peopleIn` for the eligible market, including the existing walk test at set points. Require known data and a positive market and weekday share. Distinguish zero requests from blank input. Reject negative or non-finite entries. Do not derive a rate from a future market for a current observation. Ignore late responses to edited inputs.
4. Store the unrounded rate and its basis. `rate = requests × 1,000 / (eligible market × reference weekday share)`. Derive low and high using the effective project ratios about typical, checking the divisor. Keep the rate through hours, fleet and growth changes. Recalculate the forecast market and service share only. On a changed boundary, pattern or eligible places, keep the record, flag it for review and withhold its application until confirmed or replaced. Do not silently substitute another demand source.
5. Trace `ZoneService`, `ZoneDesign`, `project/microtransit.ts` (`serviceFor`, `OWN`, `setZoned`), `analyses/index.ts` (`zonesAsked`, `going`), `data/microtransit.ts` (`servedIn`, map calculations), `MicrotransitInputs.tsx` and `zoneWords.ts`. Guard against loss when moving between a polygon and a named zone, or switching the selected polygon. Preserve the existing per-1,000 override. Use the same effective public demand in the map and public side of Commingling for the same zone. Show the source, period, basis and effective rate in Method and export.

**Done when** 80 requests, a market of 50,000 and 80% weekday weight yield 2 per thousand. Reopening gives 80 at the same hours, 100 at full hours and 120 for a full day at 60,000. Test all patterns, sparse and missing jobs, counts of zero, duplicates, reassignment, reset, undo and old projects. Verify that a second zone never inherits the first observation. Update the Microtransit and Commingling methods and the local calibration example in the user guide.

## PR 3 · Weekday bus frequency

### Phase 4 · Build the linked calculation and save its reference

**Integrator.** Commit “Compare weekday departures against a common V3 ridership reference.” Keep this calculation separate from the general network forecast.

- Scope the first release to a single new, uncounted, editable proposed bus route with a valid peer estimate, at least three usable peers and positive weekday trips. Check the route mode explicitly. Exclude paired or replacement routes, counted originals, groups, rail, unsupported feed schedules and externally fixed costs that cannot be recomputed. Keep all existing standalone paths, including `countOf`, `pairsOf`, `ridersFor` and `ridersInAll` in `ridership.ts`. A fallback peer estimate for a changed existing route alone does not qualify.
- Capture the displayed weekday timetable only when the planner explicitly starts a comparison. Save the reference label, route identity, per-direction weekday bands including overrides, design signature and named options with stable IDs on the result. Use the existing project edit and undo system. Keep option schedules private to this comparison. Never add them as routes, peers, new map features, costs in the linked costing tool or members of the network totals.
- Recompute the reference peer estimate once per common input set using `engines/ridership.ts` (`peersOf`, `fromPeers`), `analyses/index.ts` (`ridership.ask`), `data/ridership.ts` and the reference timetable's own trips and hours. Keep exclusions and warnings. A new count, exclusion, cost, common market year or assumption refreshes all rows together. A count on the subject ends eligibility. A route or timetable edit cannot silently replace the reference. Preserve options, mark incompatible comparisons stale and require explicit **Set reference** or removal. Block broken links on deletion, avoid stale exports and honor locked results.
- The only comparison variable is departures within the same service windows. Keep alignment, stops, directions, patterns, run times and common market fixed. Use `engines/schedule.ts`, existing direction and costing logic in `data/costs.ts` (`networkCost`) and `engines/cost.ts` (`costRoute`). Sum actual weekday departures across directions. Respect loops, unequal directions, gaps, partial headways and periods crossing midnight. Count a peak-only change by actual trips. Do not assume twice one direction, invert average headway or scale dollars by frequency.
- Add a pure helper in `engines/ridership.ts`. For each nonzero option use `reference boardings × (option departures / reference departures) ^ Trips`. Read `elasticitiesOf(study).trips`. The current typical value is 0.65. Use unrounded numbers throughout. Apply the typical factor to all three reference levels. Separately compute the three incremental responses from the same typical reference with each Trips elasticity, ordered numerically for cuts. Never subtract extremes of independent estimates.
- Calculate weekday boardings, change, boardings per revenue hour, cost per boarding and incremental weekday cost per additional boarding. Use matched periods and actual costs. Leave ratios with no valid denominator blank. Zero service is a special removal case with zero boardings and no per-boarding cost. A zero or missing reference cannot be used. Reuse `isLarge` for positive ratios outside 0.5–2. A same-count retiming has no modeled gain.

**Done when** 500 boardings at 60 departures give about 319 at 30, 500 at 60, 651 at 90 and 785 at 120, before V3 display rounding. Doubling adds about 116, 285 or 500 under the default responses. A $1,000 weekday cost increase at double service gives about $3.51 per added boarding with unrounded inputs. Check edits, cuts, sorting, repeated and reversed comparisons with one reference, deliberately rebasing, override values of 1 or more, fewer than three peers and all excluded cases. Assert identical standalone and network totals. Focus on `ridership`, `ridersInApp`, `schedule`, `cost`, `results` and `openFile` tests. Update [Ridership](../methods/ridership.md) and [validation](../methods/ridership-validation.md) with the calculation and evidence limits.

### Phase 5 · Put the comparison in the existing forecast

**Integrator for design, implementer for controls and tables.** Commit “Add Compare frequency to an eligible bus forecast.”

1. Use the placement above. Opening a section must not edit a project. **Add option** starts the first comparison by copying the visible timetable and naming its reference. Use existing editable names and remove controls. Later options start from the same reference. Keep the reference row first. Make deliberate rebasing undoable. Keep the section available for an existing stale comparison so the planner can resolve it.
2. Reuse the weekday bands, period popover and direction choices in `ui/schedule/`. Limit editing to frequency within the reference windows. Allow splitting a period for a peak change while preserving service windows. Hide weekend, span and copy actions that do not apply. Detect direction overrides before offering a joint edit. No new elasticity field.
3. Put option name, trips, typical boardings and change in the compact table. Use the current bottom table pattern beside `ridersTable` and `peersTable` for detailed productivity, costs, levels and response sensitivities. Preserve the reference, exclusions, effective elasticity and option identity in Method, print and exports. Keep comparison rows outside route totals.
4. Keep the warning about comparing independent forecasts in the guide. Explain the meaning of route boardings, the implications of elasticity at or above 1, how to choose a funded reference, and why crowding, reliability, connections, diversion and peak effects need separate review. Only show short warnings for actual problems.

**Done when** an eligible planner can compare three schedules, edit the middle one, exclude a peer, reorder, reopen and export without moving the reference or changing the other options' schedules. Check the real timetable and totals are untouched. Compare a counted route, a new loop and a mixed network in `test/e2e/compare.spec.ts` and `demand.spec.ts` with focused new coverage. Review both themes and the guide links. Update the existing forecast guide, Method rows, print assumptions, changelog and settings reference.

## PR 4 · Microtransit operations

### Phase 6 · Make driving speed explicit and locally adjustable

**Implementer with integrator review of shared rules.** Commit “Use the effective driving speed of each V3 microtransit zone.”

- Keep the project setting `vehicleSpeed`, 22 mph fallback, current 5–60 mph bounds and existing precision. Rename **Average speed** to **Driving speed** under Demand-response vehicles. Define travel between stops in the tooltip. Keep the project setting's existing scope. Show the effective speed as a compact value beside the fleet comparison and in Method. Use a range or per-zone values for mixed speeds.
- Offer a blank optional **Driving speed** override beside the existing cost and minimum-vehicle fields in Zone settings or the result's existing Inputs for ordinary polygons. Use the inherited value as placeholder. Do not add an Advanced panel. Clearing restores project inheritance. Keep this override specific to standalone Microtransit. Verify it never changes another zone, ADA, Commingling or the public demand calculation.
- Pass explicit effective rules per zone through `project/assumptions.ts`, `project/microtransit.ts`, `analyses/index.ts`, `data/microtransit.ts` (`serviceOf`) and `engines/dispatch.ts`. Resolve inheritance before encoding a shared rule and per-zone exceptions. Reordering zones must have no effect.
- Document a practical local check in the existing guide. Prefer operator driving times including empty approaches, or roughly 12 representative short trips across peak and midday. Divide total V3 miles, currently straight-line miles × 1.3, by total matching driving hours using consistent weights. Include signals and congestion. Exclude waiting for work, pickup waits and dwell. Describe barriers and the risk of correcting the same detour twice. No traffic API or extra setup.

**Done when** 26 modeled miles in 80 minutes give 19.5 mph before field rounding. Check inheritance, clear, minimum and maximum, mixed-zone order, fixed and target fleets, unchanged trip draws, saved projects and unchanged mixed-service rules. Focus on `microtransit`, `dispatch` and `comminglingResult` tests. Update the settings guide, Microtransit method and demand-response vehicles method.

### Phase 7 · Protect pickups and limit shared detours

**Integrator.** Commit “Limit shared detours and protect first pickup estimates in V3 microtransit.” Review separately from the comparison display.

| Shared rides | Eligibility and ride limit | Direct rides of 4, 10 and 20 minutes at default settings |
|---|---|---|
| Off | One seat for the current one-passenger requests. Allow sequential pickups. | 4, 10, 20 minutes without other riders |
| Limited | Use available seats. Maximum is the tighter of the configured ceiling and direct time plus the lesser of half the direct time or five minutes. | 6, 15, 25 minutes |
| Flexible | Use available seats and the existing configured ride ceiling, normally 1.5 times direct plus five minutes. | 11, 20, 35 minutes |

1. Replace the current `Shared rides` switch in `ServiceFields` with `ChoiceField` for general-public Microtransit. Keep the old service path for mixed dispatch. New zones and new ordinary-polygon microtransit inputs start at Limited. Keep one policy field. Avoid a second conflicting boolean. Review locked text, summaries, copies, conversion, reset and per-zone overrides.
2. Migrate existing solo and shared configurations to explicit legacy behavior. Preserve existing custom constraints and the absence of pickup protection. For a legacy zone only, use the existing `SelectField` with **Previous · solo** or **Previous · shared** selected and the three new choices. Show its exact rule in Method. Changing policy is an explicit, undoable edit. Do not label a previous shared result as Flexible. No fourth selectable policy for new zones.
3. In `engines/dispatch.ts` (`dispatchUntil`), record each new on-demand rider's first assigned pickup after a feasible insertion is accepted. For all three new policies cap future pickup at `min(request time + longest permitted wait, first assigned pickup + 2 minutes)`. Never reset this clock on later insertions. Check every affected unboarded rider and every affected ride. Preserve seat capacity, existing longest wait, committed legs, closing-time accounting and the current assignment objective.
4. Measure ride time from the end of that passenger's boarding until arrival at their drop-off. Include intermediate stops. Apply the configured ride limit once. Do not change booking windows, ADA rides or any Commingling dispatch. An on-demand request inside a mixed run can also lack a booking window. Pass an explicit standalone policy from `zonesAsked` through `serviceOf`. Do not identify the analysis by the absence of a window. Preserve the prior mixed-service seat rule independently.
5. Use `sharing`, `servedBy` and `fleetFor` to report the fraction of served passengers whose rides overlap and mean extra onboard minutes over direct travel across all served riders, including zeros. Keep passenger overlap distinct from the fraction of passenger-minutes shared. No pickup means neither measure is available. Retain the earliest qualifying fleet under the effective minimum, average wait and served-share goals. Never assume savings are monotonic.

**Done when** a first pickup at minute 8 can move to 10, and a third insertion cannot move it to 11. A first pickup at minute 24 with an absolute limit of 25 can move only to 25. Test the ride limits above, a tighter custom ceiling, simultaneous stops, one seat, no matches, no riders, shared segments, minimum fleet, after-hours completion, over 60 vehicles, fixed and target runs, legacy reopening and mixed-service isolation. Cover `test/dispatch.test.ts`, `test/zones.test.ts`, `test/microtransit.test.ts`, `test/commingling.test.ts` and `test/e2e/zones.spec.ts`. Keep the historical benchmark intact and add a separate policy replay. Document five and two minutes as planning judgments and disclose the historical fleet result.

### Phase 8 · Show when traffic or sharing changes the decision

**Integrator for worker and UI, structural verification.** Commit “Compare slower driving and solo operation in the existing V3 fleet result.”

- Extend the existing wait section for a single zone with a collapsed **Compare operations** control. Preserve the vehicle alternatives and current-row emphasis. Use the normal table below the map for wider or multiple-zone detail. Keep only effective speed, sharing choice, overlap, extra ride minutes and meaningful changes in the expanded view. Use the standard table and row patterns. Do not transfer the research demo's styling or explanatory copy.
- On request, rerun the typical workload for the same displayed day. Use exactly the same demand, locations, starts, adaptive days, seeds, hours and operating assumptions for every comparison. Run **Slower** at 18 mph for the 22 mph fallback. With a local speed use an available local slower measure or 80% of effective speed, rounded and bounded like the field. Label the actual speed. Run **Off** separately at the selected speed, holding pickup protection constant, including for legacy service.
- Skip a duplicate speed and solo comparisons when already solo or at one seat. Suppress unchanged decision rows while retaining actual overlap and added minutes in detail. A target fleet compares signed changes in vehicles in service. A fixed fleet compares served passengers and wait. Never add separate effects together. Show a failed search through 60 as a limit. Preserve the distinction between an estimate, a true zero and unavailable data.
- Use `results.ts` and `worker/jobs.ts` with the existing progress and Stop behavior. Do no extra dispatch during routine edits. Cache by the full inputs and method. Cancel obsolete jobs and reject stale replies on edits, restore or removal. A comparison failure must leave the main result usable. Keep comparison data separate from the requested fleet, annual budget and map. Include completed, current comparisons with their scenario inputs in exports. Do not trigger heavy simulation just to print.

**Done when** the same input produces the same requests and selected fleet before and after expanding. Verify cancellation, rapid changes, unavailable results, duplicate cases, one-seat service, lower speed bound, fleet ceiling, mixed service days and no extra simulations on initial load. For the research baseline, South Davis used 287 requests and required 7, 6 and 6 vehicles under Off, Limited and Flexible. Confirm that equal fleet requirements can coexist with different rider impacts. Investigate deviations against the pinned experiment before changing any expected result.

Update the Microtransit and vehicle methods, existing analysis guide, user guide and print assumptions. Record measured initial and expanded runtimes on a small and a busy zone. Review the actual views in light and dark and attach representative screenshots to the PR.

## Review and release checklist

For each PR, include a short planner-facing summary, scope and exclusions, dependencies, before-and-after example, old-project behavior, relevant study and method links, evidence limits, checks actually run, failures and any unverified items. State whether it changes the app or contains research only. Include table, print and export checks for changed results. Record the integrated commit, project version and calculation version used for review. Do not claim the research examples are measured service improvements.

| Review example | Acceptance criterion |
|---|---|
| New route with 500 reference boardings | Double departures gives about 785 before display rounding. Ordinary forecasts and actual counts are unchanged. No option enters a total. |
| Weekend-only service and one mixed fleet | One actual day throughout. Served plus unserved reconciles to demand. A missing wait never looks like immediate pickup. |
| Existing project with custom settings | Old weekend factors, seat behavior and pickup rules survive opening, recalculation and reopening. Any change is deliberate. |
| Two zones in either order | Each keeps its own observation, market, service, speed and policy. The same independent inputs yield the same outputs. |
| Sharing saves no vehicle | The comparison gives no credit for a vehicle saved. Rider overlap and time costs remain inspectable. |
| ADA and Commingling | Booked requests and historical dispatch rules are unchanged. Identify any public-side demand change separately. |
| Planner working without local data | No new required step, setting or input. Explanations remain in tooltips, Method and the existing guides. |

**Later evidence work.** Request aggregate zone-by-month, day-type and service-span figures. Separate passenger requests, bookings, capacity denials, retries, completions, cancellations, party size, actual waits, occupied and empty driving, stop time, fleet hours and overlap. Prefer a before-and-after fleet change with stable boundaries and fares. Validate demand, riding time and dispatch separately against actual supply. Hold out whole agencies before adjusting defaults. Keep identifiers and client records outside this public repository.

**Closeout.** After acceptance, move this plan to `v3/docs/archive/`, update the plans and archive indexes, fix links, and move lasting decisions to `docs/decisions.md`, the methods and applicable guides. Recheck `v3/CLAUDE.md` and `docs/status.md`. Preserve earlier studies and their stated limitations.

## Progress log

| Step | Status and evidence | Next handoff |
|---|---|---|
| Preparation · December 30, 2026 | Primary agent only. Reviewed V3 rules, PR bases, code, actual rendered controls and method panels. Prepared the two offline studies, verified the bus outputs and checked microtransit summary calculations against recorded runs. No app edits or delegation. | Review proposed R1–R3 and the scope of each model change. Confirm current main and PR integration before starting Phase 1. |
| R1 · Bus study | Primary agent, `5fd62fb`. Replayed the frequency comparison with the pinned engine. The recorded numerical outputs matched. | Review the tradeoff between change and level accuracy. |
| R2 · Microtransit study | Primary agent, `ab88533`. Verified demand, supply, speed and sharing summaries against the saved runs. | Review the weekend assumptions and the limits of the fleet evidence. |
| R3 · Plan and indexes | Primary agent. Prepared for PR 1 on `codex/v3-forecast-plan`. V3 type checking, 1,709 unit tests, build, local links and data checks passed. No production interface changed. | Record the merge revision and PR link when starting Phase 1. Confirm the integrated base and approved scope. |
| Phases 1–3 | Pending. | Begin with `dayShown`, `servedIn`, `zonesEstimated`, `microtransitFigures` and `SourcesDialog`. |
| Phases 4–5 | Pending. | Start from `ridersFor`, `networkCost`, `RidershipAnswer` and `ScheduleField`. |
| Phases 6–8 | Pending. | Start from `serviceFor`, `zonesAsked`, `serviceOf`, `dispatchUntil` and `fleetFor`. |

Append one row per completed phase with the responsible class, actual files and entry points, checks, review findings, approved deviations, PR and next action. Keep this log usable without the original conversation.
