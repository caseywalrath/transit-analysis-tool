# Microtransit calibration study for V3

Start with [the report](V3-microtransit-study.md). Open [the interactive study](Demand-and-fleet.html) locally in a browser. It works offline. The desktop browser may download the linked Markdown file. [zones.csv](zones.csv) separates passenger observations and request assumptions.

## Reproduce from the study snapshots

Use Node 24 with the existing V3 dependencies at [the study revision](https://github.com/caseywalrath/transit-analysis-tool/tree/eba440defa55b119dace56d984bd657097c6088a). Run from this study directory. Replace REPO with the checkout folder that contains v3. Run these commands in a disposable copy of this folder to keep the recorded outputs intact. The offline analysis scripts write only in the current directory. Use Python 3 in UTF-8 mode (`python -X utf8` on Windows) for the weekend and packaging checks.

```text
node compare.mjs "REPO"
python weekend.py
node simulate.mjs "REPO"
node supply.mjs "REPO"
node demo.mjs
python verify.py
```

The first two commands cover the weekday and weekend comparisons. The simulation and supply checks take longer. The included HTML, results, and charts use precomputed simulations. An optional browser check uses Playwright from the V3 checkout and an installed Chromium browser. Run `node check.cjs "REPO"`.

## Operating speed and fleet productivity

Open [the interactive operating comparison](Speed-and-productivity.html). The fixed case holds each zone's fleet at its own 22 mph shared target. The target case resizes at each speed. Both show the full daily cost of service through final unloading at $90 per hour, expressed per completed ride.

Run the following from the study folder after the baseline study outputs are available. The first command runs the 12 mapped zones. The second exercises the repository's 14 historical comparison cases. The last two use only the included results and Python's standard library.

```text
node operations.mjs "REPO"
node reference.mjs "REPO"
python speed.py
python explorer.py
```

Optional checks are `node check-speed.cjs "REPO"` for Chromium and `python bundle.py` to verify and rebuild the archive.

- [fleet-by-zone.csv](fleet-by-zone.csv) has 132 scenarios with fixed and target results. Standard uses six seats, solo uses one and two uses two. Tight allows 1.25 times direct travel plus two minutes. That is an experimental value independent of current settings increments.
- expectedRequests is V3's fractional estimate. requests is the integer used for sampling. completed is the mean number carried per simulated day. expectedRides multiplies the unrounded forecast by the simulated completion share, matching V3's reporting. Cost per ride and productivity use expectedRides. Vehicle time and distances come from the integer dispatch. Tables use raw values before rounding, so rounded percentages and counts may differ slightly.
- v counts active vehicles. hours includes service through final unloading. wait and ride are minutes per completed passenger. ride excludes the rider's own boarding and unloading minutes. shared is the fraction overlapping another rider. sharedTime divides overlapping passenger-minutes by all passenger-minutes on board, excluding each rider's own stop minutes. direct and passenger are modeled direct and actual routed miles per served rider in the simulation, including the 1.3 distance multiplier. miles and empty are total vehicle miles and the subset driven without riders per day. idle is the fraction of in-service time left after driving and stops. Vehicles start at the model's waiting locations. Garage moves are excluded.
- operations.json and short-detours.json store the individual runs and the adjacent whole-fleet observations used for the LA comparison. workload.json repeats LA at three volumes. The LA operational diagnostics use the simulated counts for overlap and time. The report applies the simulated completion shares to the fractional demand for its workload table. reference.json preserves the original square-zone definitions, with reported waits represented by the midpoint of an interval where necessary. See [the original benchmark](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/test/zones.test.ts) for case conventions.
- [rideshare.csv](rideshare.csv) summarizes the grouped Chicago extracts. A band of 3 means 3 to under 4 miles. All times are local and ending hours are exclusive. The four chicago-2024 CSVs retain 6 am through 8 pm, grouped by hour, band and match status. They keep pickup areas for the unmatched 3 to 4 mile comparison only. Area 0 means all areas combined. For an optional refresh run `python chicago.py` with the requests package in a fresh folder, then `python reduce-chicago.py`. Use the four files in the resulting reduced directory. No trip identifiers or coordinates are requested. Minnesota inputs are the published total minutes, miles and shares in speed.py. Annual transit inputs are in ntd-dr.csv. The report links the source material.

## Shared rides

[Try the selector](Shared-rides.html). The research scenarios include four workloads in four zones, plus five scenarios for all twelve. The fractional demand is rounded to whole requests for the dispatch comparison. In a fresh extraction the snapshots are sufficient to run the two Python commands. For a full replay run the following in order.

```text
node pooling.mjs "REPO"
node pooling.mjs "REPO" more
node pooling.mjs "REPO" options
node pooling.mjs "REPO" matched
python pooling.py
python sharing-view.py
```

The script reads the pinned engine, retains the original pickup time and applies the optional restriction on the latest pickup in memory. It verifies unchanged central dispatch against the original function on identical requests. Each case uses the same random sequence for all policies. There are 568 mapped comparisons including repeated controls and 70 historical checks. The matched replay verifies the Limited target results against the original test series. Optional browser check with Playwright and local Chromium is `node check-sharing.cjs "REPO"`.

- [sharing-summary.csv](sharing-summary.csv) aggregates the scenarios. [sharing-zones.csv](sharing-zones.csv) holds zone results. For the main three choices use scenario options with off, limited and pickupOnly (Flexible). They all restrict pickup revisions to two minutes. ratio2 is a 1.5 times direct rule with pickup protection. The fixed fleet in options is the current shared fleet by zone. In dwell and paired- scenarios it is the protected solo fleet under those conditions. The first group of target columns always uses each policy's smallest qualifying fleet.
- central uses today's existing rules (current), existing solo (solo) and the candidate policies. locked permits no pickup changes, strict caps at the lesser of 25% and three minutes with pickup protection, priorTest allows 1.25 times direct plus two minutes. rideOnly applies Limited detours without pickup protection. ratio allows 1.5 times direct without pickup protection. In this initial series fixed uses each scenario's unmodified shared target fleet. The later paired- scenarios use the common pickup protection for all three policies. Use paired- to compare new choices.
- share is the share of served passengers on board with another at any point. timeShare uses overlapping minutes after each passenger's own boarding through arrival at drop-off. The earlier operating study counts boarding of the other passenger as overlap for those already seated. Compare definitions consistently. rideExtra averages in-vehicle minutes over direct travel. over5 and overHalf are separate fractions with excess ride time above five minutes or half the direct time. slip2 and slip5 use changes to the first pickup estimate. overBoth is the union of the two ride thresholds and the two-minute pickup threshold. elapsed includes waiting and the rider's own boarding.
- Paired comparisons in fixed runs match by request index within a zone and simulated day. paired counts those completed in both runs, only those served by the tested option alone, lost those served only by its solo comparison. delta measures average change in request-to-drop-off minutes for the common requests, slower5 the fraction arriving over five minutes later. Negative delta means faster. No day-level passenger information is retained. Aggregate averages use mean daily completed passengers or paired counts for weights.

## Inputs

- observations.json contains the 19 zones. The homes array contains all households, households with no vehicle and households with one vehicle. Values reflect block allocation. The two Maryland rows also store the earlier booking averages. Service hours in the LA rows are total weekday vehicle-hours. Time windows are minutes since midnight.
- new.geojson holds the twelve proxy geometries. Each ID matches its count snapshot. The Utah features come from [the Fall 2023 layer](https://www.arcgis.com/home/item.html?id=ee304c3458a34e0a8fa9caaa499a2c82) and LA from [the Metro Micro Suitability Index layer](https://services2.arcgis.com/zzN1kKcv4jyJtkCg/ArcGIS/rest/services/Metro_Micro_Suitability_Index_Updated/FeatureServer/400). See the report for matching limitations. Historical inputs for the other seven zones are in the pinned repository.
- simulation-blocks.json holds sorted public census-block inputs for the 12 additions. Each entry is longitude, latitude, residents, residents weighted by household mobility, and jobs. The V3 sampler uses the last two values for trip locations. No observed passenger locations are included.
- ntd-dr.csv is a reduced extract from [FTA service data](https://data.transportation.gov/resource/wwdp-t4re.csv?%24limit=200000&mode=DR). weekend.py can regenerate it when run in a clean folder with that download named dot.csv. The 2025 LA data are excluded because of the transition between providers. The 2023 and 2025 records are sensitivity checks. weekend.json contains transcribed DART GoLink readings in weekday, Saturday, Sunday order from the linked board report.
- cars.json and the twelve total files allow `node collect.mjs "REPO"` to reassemble observations.json offline. The script calls the pinned Part B study and reconciles the Montgomery County numbers with the cited county report.
- The optional geography scripts refresh.mjs, cars.mjs and blocks.mjs document the public data extraction. They are separate from the offline reproduction. For new source pulls use a fresh working directory containing the scripts and new.geojson, the `CENSUS_API_KEY` environment variable, and unrestricted access to Census and TIGERweb. Run `node refresh.mjs "REPO"` first, then `node cars.mjs "REPO" "OLD-CACHE"` and `node blocks.mjs "REPO"`. OLD-CACHE is the external Census cache produced by the prior seven-zone Part B geography refresh. The prior study's optional refresh also writes its own counts file, so use a disposable checkout if rebuilding those source data. Raw agency files, Census responses and app configuration are excluded from this package.
- The dispatch runner evaluates the existing three-day case and the proposed adaptive days using the same Part B functions. It restores its in-memory seed list after each call. Agency-reported results were never used to set the simulated demand for those zones.

Consult the report before transferring assumptions. The sample contains no clean national series of eligible passenger requests. In particular, a simulated completion percentage cannot convert recorded passengers to historical demand.
