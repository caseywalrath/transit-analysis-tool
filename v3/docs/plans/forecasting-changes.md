# Forecasting changes: design brief

**Status:** Part A is complete locally on `codex/v3-forecasting-changes` from main at `88095a8` (PR #95). Phases 1 through 8 are complete. [Part A review](forecasting-part-a-review.md) is ready for a pull request. Phase 9 starts Part B.

## Session plan

Work in V3 only. Start a session by checking the branch and the progress log. Keep each phase independently reviewable. Use the original A and B numbers below to find the requirements and tests. The first phase is small enough to check the full workflow without waiting on outside data.

| Phase | Scope and class | Stop when |
|---|---|---|
| 1 | A2 • Forecast layer (I) | Totals show +2,000 and Changes shows +12,000. Check blanks, losses and zero in both themes. |
| 2 | A1 • Count arithmetic (P) | A route count takes precedence over stop detail for that day. Totals beat parts. Preserve stop counts and skip footers. Test the 9,000 and 400 examples. |
| 3 | A1 • Ambiguous files (P) | Resolve one matching agency automatically. Ask only about unresolved columns. Test cancel, undo, the 300 versus 900 example, period choices, repeat rows and table focus. |
| 4 | A1 • Bus warning (P) | Check the proposed limit against the busiest bus routes at all five agencies. Document sources, maxima and any missing evidence. Test rail, zero hours and the 250,000 example. |
| 5 | A3 and the fixed-route column of A5 (I) | Compare feed, drawn, loop and overridden run times. Check 25 to 30 minutes, unchanged riders, $9.95 before display rounding, totals and blanks. |
| 6 | Microtransit labels and hours in A5 (I) | Verify requests and completed rides stay distinct across the panel, tables, map, print and exports. Check after-hours totals and unknown fleets. |
| 7 | A4 • Simulation (P) | Time the three cases before editing. Compare all 14 zones, replay and locked results after editing. Record old and new values. Stop on a slowdown over five seconds. |
| 8 | Part A review (P) | Check the documents, old projects, full test suite and pictures. Prepare the first pull request for review. |
| 9 | B1 • Requests (P) | Rebuild the observed weekday figures first. Work in batches by agency. Publish the boundary grades, rate table and sensitivity to removing each agency. Leave defaults alone. |
| 10 | B2 • Frequency (P) | Reproduce the 420 routes and 16 launches before comparing methods. Record the candidates and tests before running them. |
| 11 | B3 • Time of day (P) | Reproduce the Pittsburgh estimates before testing weights. Record the agency coverage and changes that did worse. |
| 12 | Part B review (P) | Give one decision per study. Isolate each qualifying method change in its own commit with five examples. Prepare a separate pull request. |

P covers work that needs judgment across modules. I covers changes with a defined outcome. These labels describe the scope of review. For a study that spans sessions, record the last completed source, baseline and next test. Keep raw data outside the repository. No merge is part of this plan.

## Design brief approved December 29, 2026

**For:** the agent that builds it. The result will be reviewed as pull requests.
**App:** Version 3 only (`v3/`). Leave version 2 alone.

This brief replaces the 18 recommendations in "Assessing ridership forecasts in the Transit Analysis Tool". Where the two differ, follow this brief.

## 1. The goal

Make Ridership Forecast and Microtransit harder to misread, without making them harder to use. The app is for high-level planning by a practicing transit planner.

Version 2 had analysis modules that each worked in their own way. They were hard to learn, hard to remember and hard to use with other data. Test every design choice against one question:

> Does this give the planner something new to set, confirm or remember?

If it does, look for a way without it. If there is none, stop and ask.

**There are two parts, and each gets its own pull request.**

| Part | What | Changes the app? |
|---|---|---|
| A | Five small changes | Yes |
| B | Three studies with public data | Only if a study passes its test, and then in a commit of its own |

Finish Part A first. It must not wait for the studies.

## 2. Before you start

**Branch.** Start from the latest `main`. It holds PR 95, merged on December 29, 2026, with the corrections from PR 94 and three more. The old branch `codex/v3-forecast-fixes` lacks those three, so do not build on it.

**Read first:**

- `CLAUDE.md`, `v3/CLAUDE.md` and `AGENTS.md`. Their rules hold here.
- `v3/docs/methods/ridership.md` and `v3/docs/methods/ridership-validation.md`. The second one has every test already run, including methods that were tried and dropped.
- `v3/docs/methods/microtransit.md` and `v3/docs/methods/demand-response-vehicles.md`.
- `v3/docs/decisions.md`, rows L3, L9 and G6, and the "Left out" list.

**Save this brief** as `v3/docs/plans/forecasting-changes.md` in the first commit, add it to the table in `v3/docs/plans/README.md`, and keep its status line current.

**The repository is public.** Use only public or made-up data in code, tests, documents and commit messages.

**Pull requests.** You may open both. Do not merge them. Merging to `main` publishes the app within minutes, and only the lead decides that.

## 3. Part A: five small changes

Line numbers move, so search for the names given here.

### A1. Ask during a count import only when the file is ambiguous

**Problem.** Some valid files give wrong counts, and the app says nothing. All of these were tried:

| File | Result now | Should be |
|---|---|---|
| Route 15 with a route total of 9,000 (stop left blank), plus stop rows of 5,000 and 4,000 | 18,000 | 9,000 |
| Direction rows Total 400, North 220, South 180 | 800 | 400 |
| Route 1 in agency A with 300, and Route 1 in agency B with 900, when the project has only agency A | 1,200 | 300, chosen by rule 6 below or by the planner |
| Column Season, with Spring 300 and Fall 320 | 620 | 300 or 320, after choosing |
| Column Riders with a monthly 250,000 | 250,000 weekday riders, at $0.19 each | The same import, with a warning in the result |

**What the planner sees:**

- **A clear file is applied at once, as now.** No preview and no confirmation. Undo takes it back in one step.
- **After an import, the table opens with the weekday boardings column in view.** Today that column can be outside the window. `showCounts` in `v3/src/ui/add/counts.ts` already does this with `tableColumn: 'weekdayRiders'`.
- **An ambiguous file stops in the Add panel** with one dropdown for each open question. Use the same `SelectField` pattern that the panel has for Latitude, Longitude and Names. Nothing is written until the planner chooses **Add**. Cancel leaves every count as it was.

**Rules:**

1. If a route has rows with and without a stop, the rows without a stop are the route's count. The stop rows count only for the stops. Decide this for each route and each type of day.
2. If a file has only stop rows for a route, add them up for the route, as now.
3. If a route has a row marked Total, All, Both or Combined beside its parts, use that row and not the parts. A row whose route is called Total is a footer. Skip it, and do not report it as unmatched.
4. Rows for the parts of a route still add up. Parts are directions, branches or patterns, trips, times of day and stops.
5. If several rows for the same route, day type and part remain, and one column tells them apart, ask which value to use. The dropdown is labeled with that column's own heading. This covers agency, season, month and year. It replaces the present refusal of files with several months or years.
6. For an agency column, choose without asking when exactly one of its values matches the name of an agency in the project's feeds.
7. If several rows remain and no single column tells them apart, refuse the file as now and name the rows.
8. Keep what PR 95 does: annual and monthly totals are refused, a fiscal year is accepted beside a day type or an average, repeated rows with riders are refused and named, and repeated zero rows are accepted.

**A warning for implausible counts.** Add one to Ridership Forecast for bus routes with too many riders per revenue hour, in the way the other warnings about a count work (`DOUBTS` in `v3/src/ui/warnings.ts`). Suggested text: "Very high riders per revenue hour: 15". Leave rail out. Put the limit in one named constant with its reason. Start from 150 and check it against the busiest bus routes of the five agencies in Part B. No real route there should be flagged. The median routes of those agencies carry 12 to 33.

**Look in:** `readCounts` and `matchCounts` in `v3/src/engines/riderCounts.ts`, `addCounts` in `v3/src/ui/add/counts.ts`, `v3/src/ui/add/adding.ts`, `v3/src/ui/add/AddPanel.tsx`, `v3/src/data/openFile.ts`. Tests: `v3/test/riderCounts.test.ts`, `v3/test/forecastIntegrity.test.ts`, `v3/test/e2e/forecastIntegrity.spec.ts`.

### A2. Show the growth that a forecast adds

**Problem.** A file with future totals looks like a file with changes. If the planner picks the wrong one, 12,000 future residents are added to the 10,000 who live there now.

**What the planner sees.** In the **Forecast** section of a polygon layer, below the table of columns, one line for each future year with the change that the layer adds: residents and jobs, each with a plus or minus sign. It updates as the columns or **Totals / Changes** are switched. There is no preview step and no button. A measure without a usable column stays blank, not zero.

**Check:** one zone with 10,000 in the base year and 12,000 in the future year shows +2,000 under **Totals**. With only the future column and **Changes**, it shows +12,000.

**Look in:** `v3/src/ui/details/ForecastSection.tsx`, and `columnsFor`, `futureYears` and `changeIn` in `v3/src/engines/forecast.ts`. Use those functions, so that the line cannot differ from what the analyses use.

### A3. Show the one-way run time before and after

**Problem.** The estimate uses minutes per mile. A detour at the same speed therefore costs through riders nothing. A detour and an extension that each reach 10% more likely riders both take a route from 1,000 to 1,064.

**What the planner sees.** One more row, **One-way run time**, under Trips and Revenue hours in Ridership Forecast, when the result is about one route that has an existing and a proposed version. The table gets the same figures for every such route. For a loop, it is one full circuit.

**The estimate must not change.** This row is information only.

**Check:** a drawn route of 5 miles at 12 mph takes 25 minutes. With a detour to 6 miles it takes 30. The result shows 25, 30 and +5, and the same riders as before this change.

**Look in:** `RiderFigures` in `v3/src/project/types.ts`, `pathIn` in `v3/src/data/ridership.ts` for feeds, `drawnRidden` in `v3/src/analyses/index.ts` for drawn routes, `v3/src/ui/results/RidershipAnswer.tsx`, and `ridersTable` in `v3/src/ui/results/resultTable.ts`. A route with its own **Run time** must show that one.

### A4. Simulate ten days instead of three

**Problem.** The fleet comes from three made-up days. Near a limit, other random days give another fleet. In a square zone of 10 square miles with 120 trips, 9 of 40 runs differed with three days, and 1 of 40 with ten.

**What the planner sees.** Nothing new. Some microtransit and commingling results change slightly.

**Do:**

- Change `SEEDS` in `v3/src/data/microtransit.ts` to ten days. Commingling uses the same list. Keep the first day the same, because the map replays it.
- Raise `METHOD` in `v3/src/results.ts`, so that saved results that are not locked are calculated again.
- Run the comparison with the 14 zones again with ten days (`v3/test/zones.test.ts`, `v3/test/fixtures/squareZone.ts`). Its expected values may change for this reason only. List each old and new value in the pull request, and update the table and the text in `demand-response-vehicles.md`.
- Correct every document that says three days.
- Measure the time of the slowest cases before and after: a large zone near 60 vehicles, several zones at once, and Commingling. Stop and report if any case takes more than 5 seconds longer.

Do not add a second run near a limit, a reliability figure or street routing.

### A5. One label and two table columns

1. **Weekday requests.** **Weekday trips** in Microtransit counts everyone who asks for a ride, also those who get none. Rename it in the panel, table, legend, print and exports of Microtransit. Leave the Weekday trips of transit routes alone, and the names in Settings. Update the guide and the method note.
2. **After closing (hours).** Add this column to the **Days** table of Microtransit, from `extraHours`. It is the fleet's total time on that day after the zone closes. Blank when the fleet is unknown.
3. **Cost per added rider, typical.** Add this column to the table of Ridership Forecast: the change in weekday cost divided by the change in typical riders, before rounding. Show it only when both rise. Leave it blank for new routes, cuts and routes without a change. The total row follows the same rule with the totals.

**Check for the third:** 1,000 riders and 40 trips become 60 trips, with $3,000 more cost each weekday. Typical is about 1,302, and the cost per added rider is $9.95.

## 4. Part B: three studies

**None of the raw data from the earlier ridership tests was saved.** The sources are public, and they answered on December 29, 2026. You have to download them and rebuild the tests. Each study starts by repeating an earlier result. If you cannot come close to it, stop and say so before you test anything new.

**Each study gives:**

- a note in `v3/docs/research/`, with the answer first, then the data, the method, the tables and the limits;
- a small table of the figures that were used, with source, page and date for each, if the license allows it (large raw files stay out of the repository);
- the script that produced the tables, so that a reviewer can repeat them;
- one recommendation: adopt, keep what we have, or not enough evidence. "Not enough evidence" is a good result.

Decide the test before you look at the outcome. Report the cases that got worse, too.

### B1. Is 1, 2 and 3 trips per 1,000 a fair range?

**Question.** Microtransit starts from 1, 2 and 3 weekday requests for each 1,000 residents and jobs. The method note calls the basis weak. What do zones in operation show?

**Where the 14 zones are:** `v3/test/fixtures/zones.json`, on `main`.

| It has | It does not have |
|---|---|
| Name, agency, software and period | The boundary of the zone |
| Square miles and hours of service by type of day | Residents and jobs |
| Trips, revenue hours, trips per revenue hour, vehicles and average wait, where they were reported | Fare, refused requests, and whether fixed routes were removed |
| The source link and page for each zone | |

`operated` in `v3/test/zones.test.ts` turns these into weekday trips. The table in `v3/docs/methods/demand-response-vehicles.md`, under "Check against zones in operation", shows the result. **Finding the residents and jobs is the main work of this study.**

**Method:**

1. Find each zone's boundary for the reported period, in the source report, the agency's map or a public GTFS-Flex feed. Trace it, save it as GeoJSON with its source, and grade it: published file, traced from a map, or estimated.
2. Count residents and jobs with the app's own method, so that the rate fits the way the app will use it. `peopleIn` in `v3/src/data/microtransit.ts` has the definition. Use the jobs year closest to the zone's period. If the report gives its own figures, show them beside yours.
3. Convert to a full weekday. The app's rate is for 6 AM to 8 PM or longer, so a zone with shorter hours needs the inverse of `tripsOn` in `v3/src/engines/microtransit.ts`.
4. Give the rate for each zone, then the median and quartiles, and the count of zones below 1, from 1 to 3, and above 3. Show the same without each agency in turn, because five zones come from one report.

**Watch for:**

- These are completed trips, not requests. A full fleet hides demand.
- Published zones are often the successful ones, and several figures come from software companies.
- Springbank Hill is in Calgary, where the app has no census or jobs data. Leave it out of the main result, or show it apart with Canadian data.
- Go2 in Muskegon has no trip count. Its trips follow from vehicles and trips per hour. Mark it.
- Trips for Northeast Washington are an average over all days.
- DART Connect has several parts, and its report gives two different sizes.
- Riders in Morrisville use fixed stops. Some other zones take bookings a day or more ahead.
- Note where a zone replaced fixed routes. Check this for Wilson, NC.
- Southern Salt Lake County may be one of the two Utah zones behind the present rate. If so, it is not independent evidence.
- Forecasts, such as the Fresno study, are not observations. Show them in a separate table, if at all.

**Decision rule.** Compare 1, 2 and 3 with the lower quartile, the median and the upper quartile. Recommend new starting values only if at least 10 zones have a usable boundary, a value is off by more than 0.5, and that stays true without any one agency. **Do not change the starting values yourself.** Recommend, and the lead decides.

Do not add a rate by income, fare, density or region. Fourteen zones cannot support it.

### B2. Does a new route respond too strongly to frequency?

**Question.** Doubling the trips of a new route multiplies its estimate by 2.2 to 2.5. For an existing route it is 1.6. Can the method be made more consistent without losing accuracy?

**Rule that any solution must keep:** the same route design always gives the same estimate, whatever was drawn before. Do not save a reference design, a first version or an edit history.

**Data.** The table under "Data" in `ridership-validation.md` links to timetables or counts for Salt Lake City, Pittsburgh, Chicago, Portland and Miami. "How to repeat the test" on the same page has the steps.

**First repeat** the test of 420 routes (median error 19%, 94% within a factor of 2) and the 16 launches (12 within a factor of 2). Newer counts may move these a little. Explain the difference.

**Then compare:**

1. The method as it is.
2. The same similar routes, each adjusted for its difference in trips with an elasticity of 0.65. The earlier test found 11 of 16 launches within a factor of 2.
3. At most two other ideas of your own, described before you run them.

For each one, give the median error and the share within a factor of 2 by agency, the launches, and the factor by which the estimate grows when trips double. Nobody has measured that last figure for the second method.

**Decision rule.** Adopt a change only if all of these hold:

- the growth from doubled trips moves at least halfway from today's factor toward 1.6;
- the median error over all routes rises by no more than 1 percentage point, and at no agency by more than 3;
- at least 11 of the 16 launches stay within a factor of 2.

### B3. Should early and late trips count for less?

**Question.** Ridership Forecast counts all weekday trips alike, so ten added trips at noon and ten at 11 PM give the same answer. Is there a basis for giving early and late trips less weight?

**Design to test.** Each trip gets a weight by its hour of departure: 1 through the core of the day, and less early and late. The app compares weighted trips before and after, in place of plain trips.

- The weights are fixed in the method, with their source. The planner has nothing to enter and nothing to choose.
- Unchanged service must reproduce the count exactly.
- Change the weight gradually between hours, and do not go below 0.5.
- Apply it only to routes that change, not to new routes.
- The warning about very large changes keeps using plain trips.

**Example:** a route has 1,000 riders and 40 trips in the core of the day. Four late trips are added. Today the typical estimate is 1,064. With a weight of 0.5 for the late trips it would be 1,032.

**Where the weights could come from.** Boardings per trip by hour, compared with midday, from at least three agencies. The MBTA publishes [bus ridership by trip, season, route and stop](https://www.arcgis.com/home/item.html?id=8daf4a33925a4df59183f860826d29ee). Its description lists the start time, season and day type of each trip, for every fall from 2016 to 2025. The file itself was not opened. Several falls may also show what happened when late trips were added or removed on a route, which is better evidence than one curve. Find the other agencies. If fewer than three agencies publish usable data, say so.

**The trap.** Boardings on a late trip understate its value, because a late trip home also makes an earlier trip possible, and that rider boards at another hour. Agencies also run late trips where people already ride. Treat the observed curve as the steepest that could be right, and test milder ones.

**Test it on real changes.** Use the 50 service changes in Pittsburgh. The method page links to the [counts](https://data.wprdc.org/dataset/e6c089da-43d1-439b-92fc-e500d6fb5e73) and the [old timetables](https://data.wprdc.org/dataset/d0175115-c16b-48a0-b2cc-ca967b23bd40).

First repeat the elasticity of 0.65 for all 50. Then repeat the split in `ridership.md`: 1.09 for the ten routes whose hours changed by more than an hour, and 0.52 for the other 40. **That split argues against a taper,** so look closely at those ten. Did they gain or lose early and late trips, or something else?

Portland cannot test this, because its reports have revenue hours and no trips by time.

**Decision rule.** Adopt the taper only if the median error over the 50 changes does not rise, and the error for the changes that gained or lost early or late trips falls. Otherwise keep the method as it is, and record why. Ten cases may well be too few.

### If B2 or B3 passes

Build it in its own commit in the Part B pull request, raise `METHOD`, and update the method note, the validation page and the known limits in `status.md`. Show in the pull request what it does to five typical examples, before and after. The lead decides whether it goes in.

## 5. Not to be built

These were considered and declined. Do not add them, not even as an option that is off:

- a confirmation or preview for every count file or forecast
- roles or types of bus routes, or premiums by type
- a file of riders by hour from the planner
- a figure for riders lost to competing routes
- a saved reference design for new routes
- a single headline estimate in place of Conservative, Typical and Optimistic
- an adjustment for the opening year
- agency targets as an input, or a pass or fail label
- microtransit demand that depends on nearby bus routes

## 6. When it is done

- `pnpm typecheck`, `pnpm test`, `pnpm build` and `pnpm test:e2e` pass from `v3/`.
- Every example with a number in this brief is a test. Never change an existing expected value to match new output, except in A4 as described there.
- You looked at every changed screen in light and dark, and the pull request has pictures of them.
- Old project files open with the same places, counts and settings. Locked results stay as they were.
- `CHANGELOG.md`, `guide.md`, `analysis-guide.html`, `adjusting.md`, the method notes and `status.md` say what is true now. They are in plain English, with complete sentences.

**Each pull request says:** what changed for the planner, which figures change and by how much, what differs from this brief and why, and what was not tested.

## 7. Stop and ask

Stop and ask the lead, with one recommendation, if:

- a change needs a new setting, panel, menu entry or confirmation that is not in this brief;
- an estimate changes that this brief says must stay the same;
- the saved shape of a project would have to change;
- you cannot repeat an earlier result;
- a rule in A1 gives a clearly wrong answer for a real agency file.

## Progress log

### Phase 1 • A2

The primary implementer added the layer summary and tests. No work was delegated. The summary uses `layerChanges(forecast, data)` in `src/engines/forecast.ts`. It calls `futureYears`, `columnsFor` and `changeIn`. The optional third argument to `changeIn` preserves missing values for display. Existing two-argument calls still use zero for missing contributions. No setting, saved field, model version or forecast result changed.

The example used a synthetic polygon. The live table showed +2,000 residents and −100 jobs. Removing the base columns and switching to Changes gave +12,000 residents. The tests also check a zero net change across polygons and skip a point in the same layer.

Both TypeScript checks, the full unit suite, all 281 browser tests and the production build passed. The checks used the local tools directly. Both themes were inspected. The dedicated code review skill was unavailable, so the primary implementer reviewed the changes directly. No agency file was tested.

### Phase 2 • A1 count arithmetic

The primary implementer handled parsing, matching, warnings and verification without delegation. The lead approved replacing the two tests that required an unmatched Total footer. Both still test real unmatched names. No other existing expected values changed.

The reader drops a route called Total before checking periods and duplicate rows. For recognized part columns, `CountRow.parts` holds the values in column order. A null marks a subtotal. `matchCounts` resolves names before combining counts. For each route and day it uses rows without stops when present. Stops keep their own counts. For crossing subtotals without a covering total, the importer now refuses the affected count set before any edit. This prevents a double count when the same boarding belongs to both subtotals.

Tests cover the 9,000 and 400 examples, per-day fallback, zero, aliases, shared stops, nested and conflicting totals, unmatched routes, a repeated footer and one-step undo. The two browser themes use a synthetic feed. No agency file, saved project change or formula change was part of this phase.

Both type checks, all 1,719 unit tests, all 283 Chromium tests and the production build passed using the installed tools directly. The warning was inspected in both themes. The primary implementer reviewed the diff directly because the code review skill was unavailable. An additional synthetic file with 25,002 rows in both orders gave 30,000 weekday boardings and 50,000 Saturday boardings with the same counts at all 100 stops.

Next is Phase 3. In `src/data/openFile.ts`, `placeRows` passes the source table to `readCounts`. Resolve agency and period choices while the table still has its original headings and values. The app discards the unplaced table in `placeAreas`. Keep pending choices out of project data. Apply them before totals, duplicate checks on the selected rows and writes. Keep rejection of period totals. Check both the immediate and manual paths in `src/ui/add/adding.ts`. The result of `addCounts` can now be unmatched names, null for no match, or a `CountProblem` for overlapping totals. Test cancel, undo, route and stop column focus and a delayed feed load.

### Phase 3 • A1 count choices

The primary implementer handled the reader, Add panel, table focus and tests without delegation. The code review skill was unavailable, so the implementer reviewed the diff directly. Existing test expectations stayed intact.

The worker calls `countTable` in `src/engines/riderCounts.ts`. It returns parsed rows and the original headings and values that could separate them. A table that needs a decision travels as `ShapeSet.countSource`. The noninteractive `readCounts` still refuses mixed periods. The Add panel calls `reviewCounts` after feeds load. It compares route and stop aliases, day types and service parts. The feed cache now keeps all agency names. This required a new cache key, with no change to project files or forecast formulas.

A unique agency name match filters the whole file, even if the agencies report different route numbers. Names ignore case and extra spaces. A matching name also limits which feeds can receive the counts. When no agency name matches, the existing route and stop matching rules still apply. A planner can choose an agency or period in Add, including when adding a table with coordinates as Riders. An extra label can be a choice when it alone distinguishes the repeated records. Indistinguishable nonzero counts block that table. Repeated zeros are safe.

`Adding.pending` and `Adding.reviews` last only while Add is open. Count-only files selected together wait for any open questions. `applyCounts` checks the selected files before making one edit. Two files assigning competing counts to the same item and day are refused together. Closing the panel during a feed read prevents a late edit. The first browser run caught the previous feed consuming the request to show weekday boardings. `TableArea` now waits for the selected table.

Verification used synthetic files. The 300 and 900 counts produced 300 for the matching agency. Choosing Fall gave 320 instead of adding Spring and Fall. A separate 100,000-row file in both orders gave 50,000 boardings and 500 at each of 100 stops. The Add panel and the stop table were inspected in both themes. No real agency count file was tested.

Both type checks and all 1,726 unit tests passed. All 288 Chromium tests passed. The full browser run started before the final correction for agencies reporting different routes. After that correction the complete unit suite and 26 feed and forecast browser checks passed, followed by the production build. The final images matched the reviewed ones. All checks used the installed tools directly.

Next is Phase 4. Check the proposed bus productivity warning against the busiest bus routes at all five agencies before deciding the limit. Start with `Doubt` and `ridersFor` in `src/ridership.ts` and `DOUBTS` in `src/ui/warnings.ts`. Leave the import of an unlabeled Riders column alone. The warning belongs in Ridership Forecast.

### Phase 4 • A1

The primary implementer checked the five public weekday counts against V3 schedule hours. No work was delegated. The [route counts and medians](../methods/ridership-validation.md#bus-count-warning) match the published sample. The maximum was 84.8 on UTA 602. No route exceeded 150. This check does not reproduce the peer estimates or launch tests in B2. Raw files stayed outside the repository.

`highBusCounts(found)` in `src/ridership.ts` identifies individual buses and peers above the threshold. The warning in `DOUBTS` names the original route once even when used as a peer. No estimate or import changed. Checked 250,000 riders, the exact boundary, zero hours, no trips, rail and excluded peers. Both type checks, 1,727 unit tests, 290 Chromium tests and the production build passed using the installed tools directly. Inspected the warning in both themes.

Next is Phase 5. Carry the weekday main pattern time from `drawnRidden` and `pathIn` to the comparison without feeding it into the elasticities. Use unrounded typical riders and weekday costs from `ridersFor` and `ridersInAll`.

### Phase 5 • A3 and fixed-route A5

The primary implementer added `RiderFigures.runMinutes` to derived answers and `comparedRunTime(project, estimate)` to the panel and table. The comparison follows the main pattern used for pace, including a drawn override or a full loop. It excludes layover. Method 25 refreshes unlocked answers. Older locked answers can omit the time. No change to the project version, settings or ridership formula was needed.

The `costadded` column uses unrounded weekday gains and the total uses net gains. The synthetic 5 to 6 mile example showed 25 to 30 minutes and +5. With unchanged trips and demand it kept 1,000 riders. With 10% more demand it gave about 1,064. Moving from 40 to 60 trips with $3,000 extra cost gave $9.95. The fixture uses a constant longitude along the detour and overrides both directions in the cost reduction check. No work was delegated.

Both type checks, all 1,730 unit tests, 292 Chromium tests and the production build passed using installed tools directly. The browser suite ran at the original width. Both new browser cases also passed at the wider desktop size. Inspected both themes. See [method and limitations](../methods/ridership.md#comparing-run-time-and-cost).

Next is Phase 6, the Microtransit labels and Days table in A5. Keep transit route and Settings labels unchanged. Use `extraHours` and leave the cell blank for an unknown fleet.

### Phase 7 • Adaptive simulation

The lead replaced the fixed ten-day proposal after it added 8.83 seconds to the large case. The primary implementer used `seedsFor(requests)` in `src/data/microtransit.ts` for each scenario and day. Commingling uses the sum of rounded on-demand and ADA requests for both fleets. Replay uses only the original first seed. Seed 9 remains reserved for starting positions. Method 26 refreshes unlocked results. No work was delegated.

Single local dispatcher timings include request generation and fleet search from 06:00 through 21:00. They exclude census downloads, drawing and rendering.

| Scenario | Original seconds | Adaptive seconds | Original and adaptive fleets |
|---|---:|---:|---|
| 100 square miles, 3,100 requests | 7.466 | 6.534 | 58 both times |
| Four squares of 10, 25, 32 and 53 square miles with 120, 300, 800 and 589 requests | 0.161 | 0.550 | 2, 6, 12, 12 to 2, 6, 13, 12 |
| 25 square miles, 300 requests and 45 advance bookings | 0.111 | 0.258 | 6 alone and 7 shared both times |

In a 10-square-mile square, 499 and 500 both gave 6 vehicles. 1,000 and 1,001 both gave 10. At 2,000 and 2,001, three days gave 19 and five or ten gave 18 for either volume. The change at the last threshold is therefore sampling alone. Keep this limitation visible. These checks are synthetic and do not establish an optimal cutoff.

The original three-day regression remains intact. A separate adaptive check in `test/zones.test.ts` compares the 14 zones with ten days. Both type checks, 70 focused unit tests including reopening and locked results, four browser tests including replay in both themes and the production build passed. The next review covers completed work only.

### Phase 8 • Review of completed work

The primary implementer reviewed the [Part A changes and old and new values](forecasting-part-a-review.md). No work was delegated. The lead approved updating the 14-zone expectations. The consolidated regression now checks the adaptive values directly, comparing the two reduced samples with ten days. All three zone checks passed. The review preserves the old numbers. Tests of all supported saved file versions passed. The full suite was omitted at the lead's request to conserve usage.

The initial review identified two follow-ups. Phase 6 was still open and the set-point test assumed three simulated days. Both are resolved below.

### Phase 6 • Microtransit outputs in A5

The primary implementer completed this phase after the initial Phase 8 review. No work was delegated. The weekday row in `ZONE_ROWS` and the map, Days, Hexagons and geographic exports now label requests. The Days column uses the existing `extraHours` rounded to hundredths of a vehicle-hour. A known fleet with no extra time shows zero. Unknown fleets have a blank. Calculations, settings, transit route labels, saved fields and method 26 are unchanged. See the changelog for geographic export field names.

All 18 Microtransit unit tests and six browser checks passed, including annual hours and cost. Verified the shared print figures, CSV and geographic export fields, inspected the panel and Days table in both themes, checked application and test types and built production. The full suite was omitted to conserve usage.

### Phase 8 • Final review

The primary implementer incorporated Phase 6 and closed the remaining set-point test with the lead's approval. No work was delegated. In `test/forecastIntegrity.test.ts`, the test checks ten days individually, 20 requests each, with distinct endpoints on all 200 requests. It still checks that a single usable endpoint fails with `noTripPair`. No production calculations changed.

All 11 tests in `test/forecastIntegrity.test.ts` and `test/zones.test.ts` passed. The branch diff against main passed the whitespace check and covers only V3. The lead requested focused testing. The [review](forecasting-part-a-review.md) is ready for the Part A pull request. Phase 9 starts the separate B1 research with observed weekday figures from `test/fixtures/zones.json`.
