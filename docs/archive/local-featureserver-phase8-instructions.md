# Phase 8 instructions: manual runs of the Local FeatureServer source

These instructions are for an agent working on the user's Windows computer. That
agent should read this file and follow it in order. The output is a single
write-up, described in step 8, which the user brings back to the cloud session.

## Rules

1. **Never modify, move or copy any `.gpkg` file.** Never commit a `.gpkg`,
   any generated data, or screenshots of the data.
2. **Do not change any code in the repository.** If something doesn't work,
   record what you did and what happened, and carry on with the next item.
3. The only git commands allowed are `git fetch`, `git checkout`, `git pull` and
   `git status`. Do not commit or push anything.
4. Report each item as **PASS**, **FAIL** or **NOT RUN**, with the reason.
   Never leave out an item that failed.

## 1. Get the code

Run these in the repository folder:

```bash
git fetch origin claude/magical-cerf-5abye2
```
```bash
git checkout claude/magical-cerf-5abye2
```
```bash
git pull
```

Then check that these two files exist:

- `tools\featureserver\gpkg_featureserver.py`
- `js\core\featureserver-source.js`

## 2. Find the files to test

The files are under this folder:

`C:\Users\13852\.codex\worktrees\larimer-statewide-smoke-current\flm_walkshed_index\data\generated\prototype\`

You need three to four files. For each one, record its full path, size in
bytes, and the row count of `pedestrian_edges`. Count the rows with Python's
`sqlite3`, opening the file read-only with `?mode=ro&immutable=1`.

| Label | What to look for |
|---|---|
| **LC**: Larimer compact | `larimer-statewide-smoke-20261125\tagged-compact\larimer_pedestrian_network_compact.gpkg` (about 165,000 lines) |
| **LI**: Larimer inclusive | `larimer_pedestrian_network.gpkg` somewhere under `larimer-statewide-smoke-20261125\` (about 880,000 lines) |
| **SC**: statewide compact | The statewide compact file (about 1.3 GB, about 2.3 million lines) |
| **SI**: statewide inclusive | `colorado-statewide-reviewed\inclusive\larimer_pedestrian_network.gpkg` (about 4 GB, about 11.6 million lines) |

The Larimer inclusive file and the statewide inclusive file have the **same
name**. Use the row count to tell them apart. If a file can't be found, mark
everything that uses it as NOT RUN.

## 3. Open the app

Open the app in **Chrome** the way the user normally does, and record which way
that is (local file, local server, or an `https://` address).

If a later step fails with a browser network or "private network" error, open
the app from the local copy instead. To do that, double-click `index.html` in
the repository folder. Then record that you had to switch.

Open Chrome's developer console (F12, then the Console tab). You'll use it to
read the numbers for each run.

## 4. The test points

| # | Place | Latitude, longitude | Files |
|---|---|---|---|
| P1 | Old Town Fort Collins | 40.5872, -105.0763 | LC, LI, SC, SI |
| P2 | Suburban subdivision, south-east Fort Collins (Harmony Rd / Ziegler Rd) | 40.5230, -105.0000 | LC, LI |
| P3 | Trail-heavy area: Spring Creek Trail at Lemay Ave | 40.5585, -105.0560 | LC, LI |
| P4 | Rural edge: Bellvue | 40.6266, -105.1717 | LC, LI |
| P5 | Downtown Loveland | 40.3978, -105.0750 | LC, LI |
| P6 | Denver Union Station | 39.7530, -105.0000 | SC, SI |
| P7 | Downtown Grand Junction | 39.0670, -108.5650 | SC, SI |

You can type each coordinate into the app's location search, then place a
Point with the Point tool. If the point lands far from any street, move it to
the nearest street and record the coordinate you actually used. Use the same
coordinate for every file.

Use the walkshed module's default settings. If the defaults don't include 5,
10 and 15 minutes, add those bands and record the settings you used. Keep the
same settings for every run.

## 5. For each file

1. **Start the server.** Open a new terminal in the repository folder and run
   the command below, with the file's path in the quotes:
   ```bash
   py -3 tools\featureserver\gpkg_featureserver.py "C:\full\path\to\file.gpkg" --port 8085
   ```
   The server prints a line starting with `Layer 0 (pedestrian_edges):`.
   Copy that address. Leave the terminal open, because it shows one log line
   per request.
2. **Connect the app.** In the app, go to Add Data → Local FeatureServer for
   Street Routing…. Paste the address, click Save address, then click
   "Use Local FeatureServer for street downloads".
3. **Run each point** listed for this file in the table above. For each point:
   1. Clear the old network first, so every load is a fresh download. Use the
      × next to "Area Roads for Street Routing" in the Add Data menu, or run
      `App.unloadRoadNetwork()` in the console.
   2. Place only this one point (delete the earlier one), open Walkshed
      Analysis and click Calculate.
   3. When it finishes, run the following in the console and copy the output:
      ```js
      JSON.stringify({ stats: App.featureServerLastStats(), source: App.roadNetworkSource(), err: App.featureServerLastError() })
      ```
   4. Copy the status message (it starts with "… Local FeatureServer street
      segments loaded"). Also copy the walkshed results: the area for each
      band, and anything else the panel shows, such as reachable length or
      population.
   5. Record roughly how long the walkshed took to calculate after the streets
      had loaded. A stopwatch estimate is fine.
4. **Run again with the Web Mercator round trip.** Stop the server with
   Ctrl+C and restart it with the round-trip switch added:
   ```bash
   py -3 tools\featureserver\gpkg_featureserver.py "C:\full\path\to\file.gpkg" --port 8085 --mercator-roundtrip
   ```
   Repeat step 3 for every point on this file, and record the same items.
5. Stop the server with Ctrl+C.

The statewide inclusive file (SI) is the largest. Its first query can be slow
while Windows reads the file from disk. Record the first-load time and the
second-load time separately.

## 6. Checks that loads fail clearly (Larimer compact, point P1 only)

Start the server on file LC with each set of switches below. Then clear the
network and click Calculate. Each load should fail with a clear message, leave
the previous state unchanged, and never draw a smaller walkshed.

| # | Extra switches on the server command | What should happen |
|---|---|---|
| F1 | `--max-record-count 200 --fail-on-request 3 --fail-mode error` | The message starts "Local FeatureServer download failed" and mentions "server error" |
| F2 | `--max-record-count 200 --fail-on-request 3 --fail-mode http500` | The message mentions "HTTP 500" |
| F3 | `--max-record-count 200 --fail-on-request 3 --fail-mode malformed` | The message mentions "not JSON" |
| F4 | `--fail-on-request 1 --fail-mode timeout --timeout-sleep 90` | After about 60 s, the message mentions "timed out" |
| F5 | `--short-pages 300` | The load **succeeds**, with the same feature count as the normal P1 run on LC and more pages |

For each one, record the message and whether a walkshed was drawn.

## 7. FLM Walk Tiles comparison

No tile release built from these files is known to exist. If you find one, run
the tile source at the same points and record the walkshed areas. If you don't
find one, mark this item NOT RUN with the reason "no matching tile release".

## 8. The write-up

Send back one Markdown document with these sections:

1. **Environment:** Windows version, Chrome version, how the app was opened,
   `py -3 --version`, and the branch and the commit printed by `git log -1 --oneline`.
2. **Files:** the table from step 2 (label, path, size, edge rows).
3. **Runs:** one row per file × point × mode (normal or round trip):

   | File | Point | Mode | Requests | Pages | Features | Load s | Walkshed s | Area 5 / 10 / 15 min | Splits / merges | Status message (short) | Result |
   |---|---|---|---|---|---|---|---|---|---|---|---|

   Requests, Pages, Features, Load s and Splits / merges come from
   `App.featureServerLastStats()`. Load s is `ms` divided by 1000.
4. **Failure checks F1–F5:** the message seen, whether a walkshed was drawn,
   and PASS, FAIL or NOT RUN.
5. **Compact vs inclusive (LC vs LI, P1–P5; SC vs SI, P1/P6/P7):** the
   difference in features and in the area of each band, as numbers and as a
   percentage. For any difference over 5 %, look at the map and briefly
   describe what's different (for example, more service roads, parking aisles
   or informal paths in the inclusive file).
6. **Normal vs round trip:** list any run where features, splits/merges or
   areas differ.
7. **Anything unexpected:** errors in the browser console, server log lines
   showing errors, slow pages (the server log prints the milliseconds for each
   request), and walksheds that look wrong on the map. Describe each one.
8. **Overall:** a PASS, FAIL or NOT RUN count across all items.
