# V3 weekday bus frequency study

Read [the bus frequency report](V3-frequency-study.md) first. Open Frequency-comparison.html locally for a self-contained demonstration. Neither requires a server.

## Reproduce the report tables

Use Node 24 and the transit-analysis-tool repository at commit eba440defa55b119dace56d984bd657097c6088a. Run these commands from a disposable copy of the study folder to keep the recorded outputs intact, replacing REPO with the path to the directory that contains v3. They read saved inputs locally and write summary files in this folder. No downloads or installs are needed to repeat the numerical study with that checkout.

```sh
node test.mjs "REPO"
node changes.mjs "REPO"
node paired.mjs "REPO"
node sensitivity.mjs "REPO"
node demo.mjs "REPO"
```

- base.mjs imports the actual V3 engine. test-out.json holds stand-alone results. The common method assumes 60 daily trips for two directions and 30 for loops. The linear key is the direct boarding normalization variant with exponent 0.65. The launch rows list agency, route, observed boardings, reference estimate, linked doubling, and stand-alone doubling. The linked doubling column always applies the same 0.65 to the named method’s base.
- changes-out.json contains the trend controls, response fits, medians and individual records. The paired field in this exploratory file is a secondary check using one fixed 2026 comparison pool. The illustrative 1.23 exponent is a proxy, not the V3 peer calculation. The main comparison in the report uses the historical V3 worker results in paired-out.json.
- paired-out.json uses the starting year's other routes. Its historical field is the primary two-schedule test. The stress section shows separate estimates and sensitivity to the reference timetable for all 419 cases. The calculation compares unrounded values. An apparent tie within 1e-8 in the productivity ratio counts as a tie.
- sensitivity-out.json contains the route bootstrap and alternate screens. demo.mjs builds the HTML from template.html.
- The fixed-route-frequency and service-span inputs are copies from v3/docs/research at the stated revision. market.json joins total weighted nearby demand and minutes per mile from the same V3 worker snapshots by agency/feed route ID. The six year-routes files store newly computed V3 worker results using the spring GTFS files identified by SHA-256 in service-span-inputs.json and the corresponding spring counts. The study uses only their saved outputs. Raw public archives and local app caches are excluded.
- boston.json gives summarized trip-level passenger counts, coverage and stop overlap. schedule.json gives independent timetable counts. Optional standard-library Python scripts boston.py and schedule.py rebuild those two files if the original archives are available. Pass the MBTA passenger ZIP path to boston.py. For schedule.py store the eight timetable ZIPs as mbta-YYYYMMDD.zip using the archive file dates from schedule.json. Boston archive dates, source links and hashes are in the saved inputs. Public datasets may change after this study.
